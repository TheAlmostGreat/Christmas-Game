import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acceptTiebreak, concludeTournament, finalStandings, tournamentStandings, tiebreakOpponent } from './finalPodium';
import FinalPodium from './FinalPodium';
import NorthPoleLobby from './NorthPoleLobby';
import { festiveFighters } from './festiveFighters';
import { createFighter, encodeFighterCommands, fighterState, idleFighterInput } from './fighterSimulation';
import { isRoundParticipant } from './fighterMatches';
import { applyRoundResult, returnToLobby, RESULTS_MS } from './lobbyLifecycle';
import type { Player, Tournament } from './types';

const players: Player[] = ['a', 'b', 'c', 'd'].map((id, index) => ({
    id, name: id.toUpperCase(), score: index < 2 ? 10 : 4, connected: true, avatarId: 'harry'
}));
const tournament = (): Tournament => ({ players: structuredClone(players), gameId: 'ice-bump', round: null });
const accept = (current: Tournament, id: string): Tournament =>
    acceptTiebreak(current, id, current.finalPodium!.id, festiveFighters.createRound);
const teamTournament = (): Tournament => concludeTournament({ ...tournament(), players: players.map((player, index) =>
    ({ ...player, score: 5, teamId: index < 2 ? 'red' : 'blue' })) });

describe('final tournament podium', () => {
    afterEach(() => { vi.useRealTimers(); });

    it('fills the open slot on an odd roster with a rounded-down average-score stand-in', () => {
        const roster = [
            { ...players[0]!, score: 2, teamId: 'pair' },
            { ...players[1]!, score: 3, teamId: 'pair' },
            { ...players[2]!, score: 8 }
        ];
        const standings = tournamentStandings(roster);
        const solo = standings.find(({ id }) => id === 'c')!;
        expect(solo.standIn).toMatchObject({ name: 'Stand-in', score: 4, teamId: 'c', connected: false });
        expect(solo.score).toBe(12);
        const evenSingles = players.slice(0, 2).map((player) => ({ ...player }));
        expect(tournamentStandings(evenSingles).every(({ standIn }) => !standIn)).toBe(true);
    });

    it('concludes only between games, freezes the roster and displays shared ranked standings in the waiting room', () => {
        const current = tournament();
        expect(concludeTournament({ ...current, round: { id: 'r', gameId: 'ice-bump', data: {} } }).finalPodium).toBeUndefined();
        const final = concludeTournament(current);
        const later = { ...final, players: [...final.players, { ...players[0]!, id: 'late', score: 100 }] };
        expect(finalStandings(later).map(({ id, rank }) => [id, rank])).toEqual([['a', 1], ['b', 1], ['c', 3], ['d', 3]]);
        const markup = renderToStaticMarkup(<NorthPoleLobby players={later.players} positions={{}} playerId="a" send={vi.fn()}
            podium={<FinalPodium standings={finalStandings(later)} />}
            fightOffer={{ opponentName: 'B', accepted: false, onAccept: vi.fn() }} />);
        expect(markup).toContain('North Pole waiting room');
        expect(markup).toContain('Final tournament podium');
        expect(markup).toContain('Fight?');
        expect(markup).toContain('Tied with B');
        expect(markup).toContain('#1');
        expect(markup).toContain('#3');
        expect(markup).not.toContain('100 points');
    });

    it('requires both eligible connected players to accept and rejects stale or duplicate requests', () => {
        const final = concludeTournament(tournament());
        expect(tiebreakOpponent(final, 'a')?.id).toBe('b');
        expect(acceptTiebreak(final, 'a', 'stale', festiveFighters.createRound)).toBe(final);
        const one = accept(final, 'a');
        expect(one.finalPodium!.accepted).toEqual(['a']);
        expect(accept(one, 'a')).toBe(one);
        const otherPair = accept(one, 'c');
        expect(otherPair.round).toBeNull();
        const fighting = accept(otherPair, 'b');
        expect(fighting.round?.participantIds).toEqual(['a', 'b']);
        expect(fighterState(fighting.round!).order).toEqual(['a', 'b']);
        expect(fighting.finalPodium!.accepted).toEqual([]);
        expect(fighting.finalPodium!.id).not.toBe(final.finalPodium!.id);
        expect(accept(fighting, 'd')).toBe(fighting);
        const disconnected = { ...one, players: one.players.map((player) => player.id === 'b' ? { ...player, connected: false } : player) };
        expect(accept(disconnected, 'b')).toBe(disconnected);
    });

    it('does not offer fights for three-way ties, mixed sizes, disconnected members or larger teams', () => {
        const three = concludeTournament({ ...tournament(), players: players.map((player) => ({ ...player, score: 1 })) });
        expect(tiebreakOpponent(three, 'a')).toBeUndefined();
        const mixed = concludeTournament({ ...tournament(), players: players.slice(0, 3).map((player, index) =>
            ({ ...player, score: index < 2 ? 5 : 10, ...(index < 2 ? { teamId: 'team' } : {}) })) });
        expect(tiebreakOpponent(mixed, 'c')).toBeUndefined();
        const larger = concludeTournament({ ...tournament(), players: players.map((player, index) =>
            ({ ...player, teamId: index < 3 ? 'team' : 'other', score: index < 3 ? 1 : 3 })) });
        expect(tiebreakOpponent(larger, 'a')).toBeUndefined();
        const disconnected = teamTournament();
        disconnected.players[1]!.connected = false;
        expect(tiebreakOpponent(disconnected, 'c')).toBeUndefined();
    });

    it('takes one acceptance per team, includes reserves, and routes active input after a knockout', () => {
        vi.useFakeTimers(); vi.setSystemTime(1_000);
        const final = teamTournament();
        expect(tiebreakOpponent(final, 'b')?.id).toBe('c');
        const one = accept(final, 'b');
        expect(accept(one, 'a')).toBe(one);
        const fighting = accept(one, 'd');
        let round = fighting.round!;
        expect(round.participantIds).toEqual(['b', 'a', 'd', 'c']);
        expect(round.participantIds!.every((id) => isRoundParticipant(round, id))).toBe(true);
        const state = fighterState(round);
        expect(state.teams).toEqual([['b', 'a'], ['d', 'c']]);
        const View = festiveFighters.PlayerView;
        const bench = renderToStaticMarkup(<View round={round} playerId="a" players={fighting.players} send={vi.fn()} tiebreak />);
        expect(bench).toContain('You will enter if your teammate is knocked out.');
        expect(bench).toContain('disabled=""');
        const jab = encodeFighterCommands(Array.from({ length: 6 }, (_, index) =>
            ({ sequence: index + 1, input: { ...idleFighterInput, jab: true } })));
        expect(festiveFighters.play(round, 'a', jab)).toBeNull();
        state.fighters['b'] = createFighter(300, 1);
        state.fighters['d'] = { ...createFighter(370, -1), health: 8 };
        round = festiveFighters.play(round, 'b', jab)!.round;
        const first = festiveFighters.tick!(round, state.startsAt + 100)!;
        expect(first.placements).toBeUndefined();
        expect(fighterState(first.round).order).toEqual(['b', 'c']);
        expect(festiveFighters.play(first.round, 'd', jab)).toBeNull();
        expect(festiveFighters.play(first.round, 'c', jab)).not.toBeNull();
        const second = fighterState(first.round);
        second.fighters['b'] = { ...createFighter(300, 1), health: 8 };
        second.fighters['c'] = createFighter(370, -1);
        round = festiveFighters.play(first.round, 'c', jab)!.round;
        const next = festiveFighters.tick!(round, second.time + 100)!;
        expect(next.placements).toBeUndefined();
        expect(fighterState(next.round).order).toEqual(['a', 'c']);
        expect(festiveFighters.play(next.round, 'a', jab)).not.toBeNull();
        const active = renderToStaticMarkup(<View round={next.round} playerId="a" players={fighting.players} send={vi.fn()} tiebreak />);
        expect(active).not.toContain('You will enter if your teammate is knocked out.');
        expect(active).not.toContain('disabled=""');
    });

    it.each([[100, 50, [11, 10]], [50, 100, [10, 11]], [100, 100, [10, 10]]])(
        'scores team timeout %i vs %i once, with draws awarding nothing', (left, right, expected) => {
            vi.useFakeTimers(); vi.setSystemTime(1_000);
            const fighting = accept(accept(teamTournament(), 'a'), 'c');
            const state = fighterState(fighting.round!);
            state.fighters['a']!.health = left;
            state.fighters['c']!.health = right;
            const result = festiveFighters.tick!(fighting.round!, state.endsAt)!;
            const finished = applyRoundResult(fighting, result, state.endsAt);
            expect(finalStandings(finished).map((standing) => standing.score).sort((a, b) => b - a))
                .toEqual([...expected].sort((a, b) => b - a));
            expect(applyRoundResult(finished, result, state.endsAt + 1)).toBe(finished);
            const returned = returnToLobby(finished, result.round.id, state.endsAt + RESULTS_MS, state.endsAt + RESULTS_MS, 'ice-bump')!;
            expect(Boolean(tiebreakOpponent(returned, 'a'))).toBe(left === right);
        });

    it('handles simultaneous knockouts with reserves and then a final draw', () => {
        vi.useFakeTimers(); vi.setSystemTime(1_000);
        const fighting = accept(accept(teamTournament(), 'a'), 'c');
        let round = fighting.round!;
        let state = fighterState(round);
        const jab = encodeFighterCommands(Array.from({ length: 6 }, (_, index) =>
            ({ sequence: index + 1, input: { ...idleFighterInput, jab: true } })));
        state.fighters['a'] = { ...createFighter(300, 1), health: 8 };
        state.fighters['c'] = { ...createFighter(370, -1), health: 8 };
        round = festiveFighters.play(round, 'a', jab)!.round;
        round = festiveFighters.play(round, 'c', jab)!.round;
        const first = festiveFighters.tick!(round, state.startsAt + 100)!;
        expect(first.placements).toBeUndefined();
        round = first.round;
        state = fighterState(round);
        expect(state.order).toEqual(['b', 'd']);
        state.fighters['b'] = { ...createFighter(300, 1), health: 8 };
        state.fighters['d'] = { ...createFighter(370, -1), health: 8 };
        round = festiveFighters.play(round, 'b', jab)!.round;
        round = festiveFighters.play(round, 'd', jab)!.round;
        const result = festiveFighters.tick!(round, state.time + 100)!;
        expect(result.placements).toEqual([[['a', 'b'], ['c', 'd']]]);
        expect(applyRoundResult(fighting, result, state.time + 100).players.map((player) => player.score))
            .toEqual([5, 5, 5, 5]);
    });

    it('awards one point when a side loses its last fighter, even if the other starter falls too', () => {
        vi.useFakeTimers(); vi.setSystemTime(1_000);
        const fighting = accept(accept(teamTournament(), 'a'), 'c');
        let round = fighting.round!;
        const state = fighterState(round);
        state.fighters['a'] = { ...createFighter(300, 1), health: 8 };
        state.fighters['c'] = { ...createFighter(370, -1), health: 8 };
        state.fighters['d']!.health = 0;
        const jab = encodeFighterCommands(Array.from({ length: 6 }, (_, index) =>
            ({ sequence: index + 1, input: { ...idleFighterInput, jab: true } })));
        round = festiveFighters.play(round, 'a', jab)!.round;
        round = festiveFighters.play(round, 'c', jab)!.round;
        const result = festiveFighters.tick!(round, state.startsAt + 100)!;
        expect(fighterState(result.round).order).toEqual(['b', 'c']);
        expect(result.placements).toEqual([[['a', 'b']], [['c', 'd']]]);
        const finished = applyRoundResult(fighting, result, state.startsAt + 100);
        expect(finalStandings(finished).map(({ id, score }) => [id, score])).toEqual([['red', 11], ['blue', 10]]);
    });

    it.each([[100, 50, [11, 10]], [50, 100, [10, 11]], [100, 100, [10, 10]]])(
        'scores a tiebreak at %i vs %i health once and returns to the final podium', (a, b, expected) => {
            vi.useFakeTimers(); vi.setSystemTime(1_000);
            const fighting = accept(accept(concludeTournament(tournament()), 'a'), 'b');
            const body = fighterState(fighting.round!);
            body.fighters['a']!.health = a;
            body.fighters['b']!.health = b;
            const result = festiveFighters.tick!(fighting.round!, body.endsAt + 1)!;
            const finished = applyRoundResult(fighting, result, body.endsAt + 1);
            expect(finished.players.slice(0, 2).map((player) => player.score)).toEqual(expected);
            expect(applyRoundResult(finished, result, body.endsAt + 2)).toBe(finished);
            const returned = returnToLobby(finished, result.round.id, body.endsAt + 1 + RESULTS_MS, body.endsAt + 1 + RESULTS_MS, 'ice-bump')!;
            expect(returned.finalPodium).toBeDefined();
            expect(returned.round).toBeNull();
            expect(Boolean(tiebreakOpponent(returned, 'a'))).toBe(a === b);
        });
});
