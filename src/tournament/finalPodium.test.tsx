import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { acceptTiebreak, concludeTournament, finalStandings, tiebreakOpponent } from './finalPodium';
import FinalPodium from './FinalPodium';
import NorthPoleLobby from './NorthPoleLobby';
import { festiveFighters } from './festiveFighters';
import { fighterState } from './fighterSimulation';
import { applyRoundResult, returnToLobby, RESULTS_MS } from './lobbyLifecycle';
import type { Player, Tournament } from './types';

const players: Player[] = ['a', 'b', 'c', 'd'].map((id, index) => ({
    id, name: id.toUpperCase(), score: index < 2 ? 10 : 4, connected: true, avatarId: 'harry'
}));
const tournament = (): Tournament => ({ players: structuredClone(players), gameId: 'ice-bump', round: null });
const accept = (current: Tournament, id: string): Tournament =>
    acceptTiebreak(current, id, current.finalPodium!.id, festiveFighters.createRound);

describe('final tournament podium', () => {
    afterEach(() => { vi.useRealTimers(); });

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

    it('does not offer fights for three-way ties or team standings', () => {
        const three = concludeTournament({ ...tournament(), players: players.map((player) => ({ ...player, score: 1 })) });
        expect(tiebreakOpponent(three, 'a')).toBeUndefined();
        const teams = concludeTournament({ ...tournament(), players: players.map((player, index) =>
            ({ ...player, score: index < 2 ? 5 : 10, ...(index < 2 ? { teamId: 'team' } : {}) })) });
        expect(tiebreakOpponent(teams, 'c')).toBeUndefined();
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
