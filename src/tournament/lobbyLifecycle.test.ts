import { describe, expect, it } from 'vitest';
import { applyRoundResult, returnToLobby, RESULTS_MS } from './lobbyLifecycle';
import type { Tournament } from './types';

const tournament: Tournament = { players: ['a', 'b'].map((id) => ({ id, name: id, score: 2, connected: true, avatarId: null })), gameId: 'holiday-rooms', round: { id: 'one', gameId: 'holiday-rooms', data: { phase: 'playing' } } };

describe('returning to the waiting room', () => {
    it('does not treat intermediate host-admin advances as completed games', () => {
        const progress = applyRoundResult(tournament, { round: { ...tournament.round!, data: { phase: 'playing', roundNumber: 2 } } }, 1000);
        expect(progress.results).toBeUndefined();
        expect(progress.players).toEqual(tournament.players);
        expect(returnToLobby(progress, 'one', 11000, 11000, 'other')).toBeNull();
    });
    it('scores once, retains the final round for ten seconds, then returns all players with scores', () => {
        const result = { round: { ...tournament.round!, data: { phase: 'finished' } }, placements: [[['a']], [['b']]] };
        const finished = applyRoundResult(tournament, result, 1000);
        expect(finished.results?.endsAt).toBe(1000 + RESULTS_MS);
        expect(finished.players.map((player) => player.score)).toEqual([8, 7]);
        expect(applyRoundResult(finished, result, 2000)).toBe(finished);
        expect(returnToLobby(finished, 'one', 11000, 10999, 'other')).toBeNull();
        expect(returnToLobby(finished, 'different', 11000, 11000, 'other')).toBeNull();
        const lobby = returnToLobby(finished, 'one', 11000, 11000, 'other')!;
        expect(lobby.round).toBeNull();
        expect(lobby.results).toBeUndefined();
        expect(lobby.players.map((player) => player.score)).toEqual([8, 7]);
    });
});
