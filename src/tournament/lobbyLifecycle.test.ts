import { describe, expect, it } from 'vitest';
import { applyRoundResult, endRoundToLobby, returnToLobby, setGameOrder, RESULTS_MS } from './lobbyLifecycle';
import type { Tournament } from './types';
import { createJeopardy } from './jeopardy';

const tournament: Tournament = { players: ['a', 'b'].map((id) => ({ id, name: id, score: 2, connected: true, avatarId: null })), gameId: 'holiday-rooms', round: { id: 'one', gameId: 'holiday-rooms', data: { phase: 'playing' } } };

describe('returning to the waiting room', () => {
    it('converts mini-game placements to Jeopardy team points once and recalls unfinished games without scoring', () => {
        const current: Tournament = { ...tournament, jeopardy: createJeopardy(),
            players: tournament.players.map((player, index) => ({ ...player, teamId: index ? 'blue' : 'red' })) };
        const result = { round: current.round!, placements: [[['a']], [['b']]] };
        const finished = applyRoundResult(current, result, 0);
        expect(finished.jeopardy?.teams.map((team) => team.score)).toEqual([600, 500, 0, 0]);
        expect(applyRoundResult(finished, result, 1)).toBe(finished);
        const recalled = endRoundToLobby(current, 'ice-bump');
        expect(recalled.jeopardy).toBe(current.jeopardy);
        expect(recalled.players).toBe(current.players);
        expect(recalled.round).toBeNull();
    });

    it('credits each Jeopardy teammate for a shared mini-game win without changing standard pair scoring', () => {
        const players = tournament.players.map((player) => ({ ...player, teamId: 'red' }));
        const result = { round: tournament.round!, placements: [[['a', 'b']]] };
        const standard = applyRoundResult({ ...tournament, players }, result, 0);
        expect(standard.players.map((player) => player.score)).toEqual([8, 2]);
        const jeopardy = applyRoundResult({ ...tournament, players, jeopardy: createJeopardy() }, result, 0);
        expect(jeopardy.players.map((player) => player.score)).toEqual([8, 8]);
        expect(jeopardy.jeopardy?.teams[0]!.score).toBe(1200);
    });

    it('does not treat intermediate host-admin advances as completed games', () => {
        const progress = applyRoundResult(tournament, { round: { ...tournament.round!, data: { phase: 'playing', roundNumber: 2 } } }, 1000);
        expect(progress.results).toBeUndefined();
        expect(progress.players).toEqual(tournament.players);
        expect(returnToLobby(progress, 'one', 11000, 11000, 'other')).toBeNull();
    });

    describe('planned game order', () => {
        it('sets and edits the upcoming order without changing a running or concluded tournament', () => {
            const lobby = { ...tournament, round: null };
            const planned = setGameOrder(lobby, ['ice-bump', 'holiday-rooms', 'ice-bump']);
            expect(planned.gameId).toBe('ice-bump');
            expect(planned.gameOrder).toEqual(['ice-bump', 'holiday-rooms', 'ice-bump']);
            expect(setGameOrder(planned, ['holiday-rooms', 'ice-bump']).gameId).toBe('holiday-rooms');
            expect(setGameOrder(planned, []).gameId).toBe('ice-bump');
            expect(setGameOrder(tournament, ['ice-bump'])).toBe(tournament);
            const final = { ...lobby, finalPodium: { id: 'final', playerIds: ['a'], accepted: [] } };
            expect(setGameOrder(final, ['ice-bump'])).toBe(final);
        });

        it('advances once after results, supports repeated games, and falls back when exhausted', () => {
            const playing = { ...tournament, gameOrder: ['holiday-rooms', 'holiday-rooms', 'ice-bump'] };
            const finished = applyRoundResult(playing, { round: playing.round!, placements: [[['a']]] }, 1000);
            expect(returnToLobby(finished, 'one', 11000, 10999, 'random')).toBeNull();
            const next = returnToLobby(finished, 'one', 11000, 11000, 'random')!;
            expect(next.gameId).toBe('holiday-rooms');
            expect(next.gameOrder).toEqual(['holiday-rooms', 'ice-bump']);
            expect(returnToLobby(next, 'one', 11000, 11000, 'random')).toBeNull();
            const skipped = endRoundToLobby({ ...next, round: { id: 'two', gameId: next.gameId, data: {} } }, 'random');
            expect(skipped.gameId).toBe('ice-bump');
            expect(skipped.gameOrder).toEqual(['ice-bump']);
            const last = endRoundToLobby({ ...skipped, round: { id: 'three', gameId: skipped.gameId, data: {} } }, 'random');
            expect(last.gameId).toBe('random');
            expect(last.gameOrder).toEqual([]);
        });

        it('does not consume the plan for a final tiebreak', () => {
            const final = { ...tournament, gameId: 'festive-fighters', round: { id: 'fight', gameId: 'festive-fighters', data: {} },
                gameOrder: ['holiday-rooms'], finalPodium: { id: 'final', playerIds: ['a'], accepted: [] } };
            const returned = endRoundToLobby(final, 'random');
            expect(returned.gameId).toBe('festive-fighters');
            expect(returned.gameOrder).toEqual(['holiday-rooms']);
        });

        it('does not consume a planned game when a different round ends', () => {
            const returned = endRoundToLobby({ ...tournament, gameOrder: ['ice-bump'] }, 'random');
            expect(returned.gameId).toBe('ice-bump');
            expect(returned.gameOrder).toEqual(['ice-bump']);
        });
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
        expect(lobby.gameId).toBe('other');
        expect(lobby.results).toBeUndefined();
        expect(lobby.players.map((player) => player.score)).toEqual([8, 7]);
    });
});
