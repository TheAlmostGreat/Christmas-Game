import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createSelectedTournamentRound, createTournamentRound, instanceState, withGameInstances } from './gameInstances';
import { isRoundParticipant } from './fighterMatches';
import { applyRoundResult, endRoundToLobby } from './lobbyLifecycle';
import { games } from './games';
import { createJeopardy } from './jeopardy';
import type { GamePlugin, Player, Round } from './types';

const players: Player[] = Array.from({ length: 32 }, (_, index) => ({
    id: `p${index}`, name: `Player ${index}`, avatarId: null, connected: true, score: 0,
    teamId: `team${Math.floor(index / 2)}`
}));
const fake: GamePlugin = {
    id: 'test', name: 'Test',
    createRound: (ids) => ({ id: crypto.randomUUID(), gameId: 'test', data: ids }),
    addPlayer: (round) => round,
    play: (round, playerId) => ({ round, points: 0, placements: [[[playerId]], [(round.data as string[]).filter((id) => id !== playerId)]] }),
    PlayerView: ({ players: roster }) => <p>{roster?.map((player) => player.id).join(',')}</p>
};

describe('large mini-game lobbies', () => {
    it('freezes only the selected connected players into a round, including small rosters', () => {
        const game = withGameInstances(fake);
        const round = createSelectedTournamentRound(game, players, ['p0', 'p2']);
        expect(round.participantIds).toEqual(['p0', 'p2']);
        expect(round.data).toEqual(['p0', 'p2']);
        expect(isRoundParticipant(round, 'p0')).toBe(true);
        expect(isRoundParticipant(round, 'p1')).toBe(false);
        expect(isRoundParticipant(round, 'late')).toBe(false);
        expect(() => createSelectedTournamentRound(game, players, [])).toThrow('at least two');
        expect(() => createSelectedTournamentRound(game, players, ['p0', 'p0'])).toThrow('only once');
        expect(() => createSelectedTournamentRound(game, players, ['p0', 'missing'])).toThrow('disconnected');
        expect(() => createSelectedTournamentRound(game, players.map((player) => ({ ...player, connected: false })), ['p0', 'p1'])).toThrow('disconnected');
        expect(() => createSelectedTournamentRound({ ...game, playerCount: 4 }, players, ['p0', 'p1'])).toThrow('exactly 4');
        const selected = players.slice(0, 20).map((player) => player.id);
        const large = createSelectedTournamentRound(game, players, selected);
        expect(large.participantIds?.slice().sort()).toEqual(selected.slice().sort());
        expect(isRoundParticipant(large, 'p31')).toBe(false);
    });

    it('starts every automatic mini-game with 32 players in four balanced instances', () => {
        for (const game of games.filter((item) => !['holiday-rooms', 'secret-santa', 'chameleon'].includes(item.id))) {
            const round = createTournamentRound(game, players);
            const instances = instanceState(round)!.instances;
            expect(instances, game.id).toHaveLength(4);
            expect(instances.map((instance) => instance.playerIds.length)).toEqual([8, 8, 8, 8]);
            expect(new Set(instances.flatMap((instance) => instance.playerIds)).size).toBe(32);
            for (let index = 0; index < 32; index += 2) {
                expect(instances.find((instance) => instance.playerIds.includes(`p${index}`))!.playerIds).toContain(`p${index + 1}`);
            }
        }
    });

    it('bounds large odd rosters and preserves ordinary smaller rounds and social limits', () => {
        const game = withGameInstances(fake);
        for (let count = 13; count <= 32; count++) {
            const instances = instanceState(createTournamentRound(game, players.slice(0, count)))!.instances;
            expect(instances.length).toBeLessThanOrEqual(4);
            expect(instances.every((instance) => instance.playerIds.length >= 2 && instance.playerIds.length <= 12)).toBe(true);
            expect(instances.flatMap((instance) => instance.playerIds)).toHaveLength(count);
        }
        expect(game.createRound(['a', 'b']).data).toEqual(['a', 'b']);
        expect(() => game.createRound(Array.from({ length: 33 }, (_, index) => String(index)))).toThrow('32');
        expect(() => game.createRound(Array(13).fill('a') as string[])).toThrow('different');
        expect(() => games.find((item) => item.id === 'chameleon')!.createRound(players.map((player) => player.id))).toThrow();
    });

    it('routes actions, hides other instances, waits for all results, and scores every winner independently', () => {
        const game = withGameInstances(fake);
        let round = game.createRound(players.map((player) => player.id));
        expect(game.play(round, 'outsider', {})).toBeNull();
        const privateRound = game.playerRound!(round, 'p0');
        expect(instanceState(privateRound)!.instances).toHaveLength(1);
        const html = renderToStaticMarkup(createElement(game.PlayerView, { round: privateRound, playerId: 'p0', players, send: () => undefined }));
        expect(html).toContain('p0,p4,p8');
        expect(html).not.toContain('p1,');
        const winners = instanceState(round)!.instances.map((instance) => instance.playerIds[0]!);
        for (const id of winners.slice(0, -1)) {
            const result = game.play(round, id, {})!;
            expect(result.placements).toBeUndefined();
            round = result.round;
            expect(game.play(round, id, {})).toBeNull();
        }
        const result = game.play(round, winners.at(-1)!, {})!;
        const tournament = { players, gameId: game.id, round };
        const finished = applyRoundResult(tournament, result, 0);
        expect(winners.map((id) => finished.players.find((player) => player.id === id)!.score)).toEqual([6, 6, 6, 6]);
        expect(applyRoundResult(finished, result, 1)).toBe(finished);
        const jeopardyPlayers = players.map((player) => ({ ...player, teamId: winners.includes(player.id) ? 'red' : 'blue' }));
        const jeopardyResult = applyRoundResult({ ...tournament, players: jeopardyPlayers, jeopardy: createJeopardy() }, result, 0);
        expect(jeopardyResult.jeopardy?.teams[0]!.score).toBe(2400);
        expect(endRoundToLobby(tournament, game.id).players).toEqual(players);
        expect(game.tick!(result.round, 1)).toBeNull();
    });

    it('ticks each instance once and retains completed instances while others play', () => {
        const game = withGameInstances({
            ...fake,
            tick: (round: Round, now: number) => now === 1 && (round.data as string[]).includes('p0')
                ? { round, placements: [[[(round.data as string[])[0]!]]] } : null
        });
        const round = game.createRound(players.map((player) => player.id));
        const result = game.tick!(round, 1)!;
        expect(result.placements).toBeUndefined();
        expect(instanceState(result.round)!.instances.filter((instance) => instance.placements)).toHaveLength(1);
        expect(game.tick!(result.round, 1)).toBeNull();
    });
});
