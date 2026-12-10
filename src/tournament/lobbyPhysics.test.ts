import { describe, expect, it } from 'vitest';
import { isLobbyInput, lobbyPositions, podiumX, stepLobby, type LobbyInput } from './lobbyPhysics';
import type { Player } from './types';

const players: Player[] = ['a', 'b'].map((id) => ({ id, name: id, score: 0, avatarId: null, connected: true }));
const right: LobbyInput = { left: false, right: true, jump: false };
const jump: LobbyInput = { left: false, right: false, jump: true };

describe('host lobby simulation', () => {
    it('validates inputs and moves only connected players within bounded time and space', () => {
        expect(isLobbyInput({ left: false, right: true, jump: false })).toBe(true);
        expect(isLobbyInput({ left: false, right: 100, jump: false, x: 9000 })).toBe(false);
        const initial = stepLobby({}, players, new Map(), 0);
        const moved = stepLobby(initial, players, new Map([['a', right]]), 100);
        expect(moved['a']!.x).toBe(podiumX(0) + 11);
        expect(moved['b']!.x).toBe(podiumX(1));
        expect(lobbyPositions(moved)['a']).toMatchObject({ facing: 1, moving: true, grounded: true });
        const stopped = stepLobby(moved, players, new Map([['a', { left: true, right: false, jump: false }]]), .05);
        const idle = stepLobby(stopped, players, new Map(), .05);
        expect(lobbyPositions(idle)['a']).toMatchObject({ facing: -1, moving: false, grounded: true });
        expect(Object.keys(lobbyPositions(stepLobby(moved, [players[0]!, { ...players[1]!, connected: false }], new Map(), .05)))).toEqual(['a']);
        expect(podiumX(49)).toBeLessThan(10000);
    });
    it('jumps on a rising edge and can land and stand on another player', () => {
        const initial = stepLobby({}, players, new Map(), 0);
        let bodies = stepLobby(initial, players, new Map([['a', jump]]), .05);
        expect(bodies['a']!.y).toBeGreaterThan(0);
        expect(lobbyPositions(bodies)['a']!.grounded).toBe(false);
        bodies = { ...bodies, a: { ...bodies['a']!, x: bodies['b']!.x, y: 105, vy: -100 }, b: { ...bodies['b']!, y: 0 } };
        bodies = stepLobby(bodies, players, new Map([['a', jump]]), .05);
        expect(bodies['a']!.y).toBe(100);
        expect(bodies['a']!.grounded).toBe(true);
        bodies = stepLobby(bodies, players, new Map([['a', jump]]), .05);
        expect(bodies['a']!.y).toBe(100);
        bodies = stepLobby(bodies, players, new Map(), .05);
        bodies = stepLobby(bodies, players, new Map([['a', jump]]), .05);
        expect(bodies['a']!.y).toBeGreaterThan(100);
    });
    it('can jump from the ground onto a nearby character', () => {
        let bodies = stepLobby({}, players, new Map(), 0);
        bodies = { ...bodies, a: { ...bodies['a']!, x: bodies['b']!.x - 70 } };
        let landed = false;
        for (let frame = 0; frame < 24; frame++) {
            bodies = stepLobby(bodies, players, new Map([['a', { left: false, right: frame < 5, jump: frame === 0 }]]), .05);
            if (bodies['a']!.y === 100 && bodies['a']!.grounded) landed = true;
        }
        expect(landed).toBe(true);
    });
    it('does not land on empty space beside a character', () => {
        let bodies = stepLobby({}, players, new Map(), 0);
        bodies = { ...bodies, a: { ...bodies['a']!, x: bodies['b']!.x + 45, y: 105, vy: -100, grounded: false } };
        bodies = stepLobby(bodies, players, new Map(), .05);
        expect(bodies['a']!.y).toBeLessThan(100);
        expect(bodies['a']!.grounded).toBe(false);
    });
});
