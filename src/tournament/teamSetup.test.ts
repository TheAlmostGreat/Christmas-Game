import { describe, expect, it } from 'vitest';
import { assignTournamentTeam } from './teamSetup';
import type { Player } from './types';

const roster: Player[] = ['a', 'b', 'c'].map((id) => ({ id, name: id, avatarId: null, connected: true, score: 0 }));
const team = (players: Player[], id: string): string => {
    const player = players.find((item) => item.id === id)!;
    return player.teamId ?? player.id;
};

describe('host tournament team setup', () => {
    it('pairs players and lets either player return to solo without keeping the old team', () => {
        const paired = assignTournamentTeam(roster, 'b', 'a');
        expect(team(paired, 'a')).toBe(team(paired, 'b'));
        for (const id of ['a', 'b']) {
            const separated = assignTournamentTeam(paired, id, '');
            expect(team(separated, 'a')).not.toBe(team(separated, 'b'));
            expect(roster.every((player) => !player.teamId)).toBe(true);
        }
    });

    it('rejects adding a third player or changing a team after points are earned', () => {
        const paired = assignTournamentTeam(roster, 'b', 'a');
        expect(() => assignTournamentTeam(paired, 'c', 'a')).toThrow('at most two');
        const scored = paired.map((player) => player.id === 'a' ? { ...player, score: 6 } : player);
        expect(() => assignTournamentTeam(scored, 'b', '')).toThrow('points');
        const scoredSolo = roster.map((player) => player.id === 'a' ? { ...player, score: 6 } : player);
        expect(() => assignTournamentTeam(scoredSolo, 'b', 'a')).toThrow('points');
    });

    it('rejects missing players and teams', () => {
        expect(() => assignTournamentTeam(roster, 'missing', 'a')).toThrow('player');
        expect(() => assignTournamentTeam(roster, 'a', 'missing')).toThrow('team');
    });
});
