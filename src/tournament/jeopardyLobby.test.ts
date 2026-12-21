import { describe, expect, it } from 'vitest';
import { assignJeopardyTeam } from './jeopardyLobby';
import type { Player } from './types';

function player(id: string, teamId: string, connected = true): Player {
    return { id, name: id, teamId, connected, score: 0, avatarId: null };
}

describe('Jeopardy lobby assignment', () => {
    it('chooses randomly among the least populated teams, including disconnected players', () => {
        const players = [player('a', 'red'), player('b', 'red'), player('c', 'blue', false)];
        expect(assignJeopardyTeam(players, 'new', () => 0)).toBe('green');
        expect(assignJeopardyTeam(players, 'new', () => 0.99)).toBe('orange');
    });

    it('keeps the existing assignment when a player reconnects', () => {
        expect(assignJeopardyTeam([player('a', 'red', false)], 'a', () => 0.99)).toBe('red');
    });
});
