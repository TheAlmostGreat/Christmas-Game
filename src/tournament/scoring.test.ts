import { describe, expect, it } from 'vitest';
import { applyGameScores } from './scoring';
import type { Player } from './types';

const players: Player[] = ['a', 'b', 'c'].map((id) => ({ id, name: id, avatarId: null, connected: true, score: 3 }));

describe('host game scoring', () => {
    it('applies individual and team awards atomically', () => {
        expect(applyGameScores(players, 'a', { points: 2, awards: { a: 5, b: 5 } }).map((player) => player.score)).toEqual([10, 8, 3]);
        expect(players.map((player) => player.score)).toEqual([3, 3, 3]);
    });

    it('rejects unknown players, invalid awards, and overflow', () => {
        expect(() => applyGameScores(players, 'x', { points: 1 })).toThrow();
        expect(() => applyGameScores(players, 'a', { points: 0, awards: { x: 5 } })).toThrow();
        expect(() => applyGameScores(players, 'a', { points: 0, awards: { b: 1.5 } })).toThrow();
        expect(() => applyGameScores(players, 'a', { points: Number.MAX_SAFE_INTEGER })).toThrow();
    });
});
