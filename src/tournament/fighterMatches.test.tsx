import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { createFighterMatches, isRoundParticipant, waitingRoomPlayers, withFighterMatches, type FighterMatchSelection } from './fighterMatches';
import { festiveFighters } from './festiveFighters';
import { applyRoundResult } from './lobbyLifecycle';
import type { GamePlugin, Player, Round } from './types';

const players: Player[] = ['a', 'b', 'c', 'd', 'waiting'].map((id) => ({
    id, name: id, score: 0, connected: true, avatarId: 'graham'
}));
const selections: FighterMatchSelection[] = [
    { seats: [{ playerId: 'a', avatarId: 'harry' }, { playerId: 'b', avatarId: 'chris' }] },
    { seats: [{ playerId: 'c', avatarId: 'nina' }, { playerId: 'd', avatarId: 'amber' }] }
];

describe('host-managed fighter matches', () => {
    it('automatically pairs larger even rosters while keeping two-player previews unchanged', () => {
        const game = withFighterMatches(festiveFighters);
        const ids = Array.from({ length: 8 }, (_, index) => `p${index}`);
        const round = game.createRound(ids);
        expect(round.participantIds).toHaveLength(8);
        expect(round.data).toMatchObject({ kind: 'fighter-matches', matches: [
            { seats: [{ playerId: 'p0' }, { playerId: 'p4' }] },
            { seats: [{ playerId: 'p1' }, { playerId: 'p5' }] },
            { seats: [{ playerId: 'p2' }, { playerId: 'p6' }] },
            { seats: [{ playerId: 'p3' }, { playerId: 'p7' }] }
        ] });
        expect(game.createRound(['a', 'b']).data).toMatchObject({ order: ['a', 'b'] });
        expect(() => game.createRound(['a', 'b', 'c'])).toThrow('even');
    });

    it('validates connected, unique players and leaves everyone else in the waiting room', () => {
        const round = createFighterMatches(festiveFighters, players, selections);
        expect(round.participantIds).toEqual(['a', 'b', 'c', 'd']);
        expect(waitingRoomPlayers(players, round).map((player) => player.id)).toEqual(['waiting']);
        expect(isRoundParticipant(round, 'waiting')).toBe(false);
        expect(waitingRoomPlayers(players, null)).toEqual(players);
        expect(() => createFighterMatches(festiveFighters, players, [])).toThrow('at least one');
        expect(() => createFighterMatches(festiveFighters, players, [selections[0]!, selections[0]!])).toThrow('one match');
        expect(() => createFighterMatches(festiveFighters, players.map((player) => ({ ...player, connected: false })), selections)).toThrow('connected');
        expect(withFighterMatches(festiveFighters).addPlayer(round, 'late')).toBe(round);
    });

    it('routes attacks only to the assigned match and awards results once all matches finish', () => {
        const game = withFighterMatches({
            ...festiveFighters,
            play: (round, playerId) => ({ round: { ...round, data: { actor: playerId } }, points: 0 }),
            tick: (round, now) => {
                const data = round.data as { order?: string[]; actor?: string };
                if (now < 2 && data.actor !== 'a') return null;
                const ids = data.actor === 'a' ? ['a', 'b'] : data.order!;
                return { round, placements: [[[ids[0]!]], [[ids[1]!]]] };
            }
        });
        const round = createFighterMatches(festiveFighters, players, selections);
        expect(game.play(round, 'waiting', {})).toBeNull();
        const attacked = game.play(round, 'a', {})!.round;
        expect(attacked.data).toMatchObject({ matches: [
            { round: { data: { actor: 'a' } } },
            { round: { data: { order: ['c', 'd'] } } }
        ] });
        const first = game.tick!(attacked, 1)!;
        expect(first.placements).toBeUndefined();
        expect(game.play(first.round, 'a', {})).toBeNull();
        const finished = game.tick!(first.round, 2)!;
        expect(finished.placements).toEqual([[['a'], ['c']], [['b'], ['d']]]);
        expect(game.tick!(finished.round, 3)).toBeNull();
    });

    it('uses per-match characters without changing the lobby avatars', () => {
        const fake: GamePlugin = {
            ...festiveFighters,
            PlayerView: ({ players: roster, player, round }) => <p>{roster?.map((item) => `${item.id}:${item.avatarId}`).join(',')} own:{player?.avatarId} duel:{round.id}</p>
        };
        const game = withFighterMatches(fake);
        const round = createFighterMatches(fake, players, selections);
        const html = renderToStaticMarkup(createElement(game.PlayerView, { round, players, playerId: 'a', send: () => undefined }));
        expect(html).toContain('a:harry,b:chris own:harry');
        expect(html).not.toContain('c:nina');
        expect(players[0]!.avatarId).toBe('graham');
    });

    it('runs real simultaneous duels to a draw at the deadline', () => {
        const game = withFighterMatches(festiveFighters);
        const round = createFighterMatches(festiveFighters, players, selections);
        const matches = (round.data as { matches: { round: Round }[] }).matches;
        const deadline = Math.max(...matches.map((match) => (match.round.data as { endsAt: number }).endsAt));
        const result = game.tick!(round, deadline + 1)!;
        expect(result.placements).toEqual([[['a'], ['b'], ['c'], ['d']]]);
        expect(result.round.data).toMatchObject({ finished: true });
    });

    it('scores each simultaneous match independently, including draws, only once', () => {
        const game = withFighterMatches(festiveFighters);
        const round = createFighterMatches(festiveFighters, players, selections);
        const matches = (round.data as { matches: { round: Round }[] }).matches;
        const first = matches[0]!.round.data as { fighters: Record<string, { health: number }>; endsAt: number };
        first.fighters['b']!.health = 50;
        const deadline = Math.max(...matches.map((match) => (match.round.data as { endsAt: number }).endsAt));
        const result = game.tick!(round, deadline + 1)!;
        const tournament = { players, gameId: round.gameId, round };
        const finished = applyRoundResult(tournament, result, deadline + 1);
        expect(finished.players.map((player) => player.score)).toEqual([1, 0, 1, 1, 0]);
        expect(applyRoundResult(finished, result, deadline + 2)).toBe(finished);
    });
});
