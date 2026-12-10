import { describe, expect, it } from 'vitest';
import { applyGameScores, applyPlacements, gameSides, rankCompetitors } from './scoring';
import type { Player } from './types';

const players: Player[] = ['a', 'b', 'c'].map((id) => ({ id, name: id, avatarId: null, connected: true, score: 3 }));

describe('host game scoring', () => {
    it('awards competition ranks through sixth, with ties skipping places', () => {
        const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
        const roster = ids.map((id) => ({ id, name: id, avatarId: null, connected: true, score: 0 }));
        const ranks = rankCompetitors([8, 7, 7, 5, 4, 3, 2, 1].map((value, i) => ({ players: [ids[i]!], value })));
        expect(applyPlacements(roster, ranks).map((player) => player.score)).toEqual([6, 5, 5, 3, 2, 1, 0, 0]);
    });

    it('adds individual scores and counts a game-side result only once per tournament team', () => {
        const roster = players.map((player, index) => ({ ...player, score: 0, teamId: index < 2 ? 'pair' : 'other' }));
        const individual = applyPlacements(roster, [[['a']], [['c']], [['b']]]);
        expect(individual.map((player) => player.score)).toEqual([6, 4, 5]);
        const teamRound = applyPlacements(individual, [[['a', 'b']], [['c']]]);
        expect(teamRound.map((player) => player.score)).toEqual([12, 4, 10]);
        expect(roster.map((player) => player.score)).toEqual([0, 0, 0]);
    });

    it('keeps tournament partners together in game sides and rejects duplicate placements', () => {
        const roster = players.map((player, index) => ({ ...player, teamId: index < 2 ? 'pair' : 'other' }));
        expect(gameSides(roster)).toEqual([['a', 'b'], ['c']]);
        expect(() => gameSides(roster.slice(0, 2))).toThrow('at least two');
        expect(() => applyPlacements(roster, [[['a']], [['a']]])).toThrow('invalid');
        expect(() => applyPlacements(roster, [[['missing']]])).toThrow('invalid');
    });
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
