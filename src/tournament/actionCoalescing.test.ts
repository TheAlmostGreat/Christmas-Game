import { describe, expect, it } from 'vitest';
import { gameActionCoalesceKey } from './actionCoalescing';
import type { Round } from './types';

const round = (gameId: string, id = 'round'): Round => ({ id, gameId, data: {} });

describe('continuous game action coalescing', () => {
    it('coalesces current direction and stop inputs within one game and round', () => {
        const elf = round('elf-escape');
        expect(gameActionCoalesceKey(elf, { input: { x: 1, z: 0 } })).toBe(gameActionCoalesceKey(elf, { input: { x: 0, z: 0 } }));
        const parade = round('penguin-parade');
        expect(gameActionCoalesceKey(parade, { target: { x: 1, z: 2 } })).toBe(gameActionCoalesceKey(parade, { direction: { x: 0, z: 0 } }));
        expect(gameActionCoalesceKey(round('solstice-sled'), { sequence: 2, x: 0, z: 0 })).toBeDefined();
        const santa = round('secret-santa');
        expect(gameActionCoalesceKey(santa, { type: 'drawing', drawing: [] })).toBe(gameActionCoalesceKey(santa, { type: 'drawing', drawing: [[[1, 2]]] }));
        expect(gameActionCoalesceKey(santa, { type: 'guesses', guesses: {} })).toBeUndefined();
        expect(gameActionCoalesceKey(santa, { type: 'drawing' })).not.toBe(gameActionCoalesceKey(round('secret-santa', 'next'), { type: 'drawing' }));
        expect(gameActionCoalesceKey(elf, { input: {} })).not.toBe(gameActionCoalesceKey(round('elf-escape', 'next'), { input: {} }));
    });

    it('keeps cutting endpoints and discrete actions separate', () => {
        const slice = round('gingerbread-slice');
        const move = { type: 'move', stage: 0, slot: 0, x: 4, z: 0 };
        expect(gameActionCoalesceKey(slice, move)).not.toBe(gameActionCoalesceKey(slice, { ...move, slot: 1 }));
        expect(gameActionCoalesceKey(slice, move)).not.toBe(gameActionCoalesceKey(slice, { ...move, stage: 1 }));
        expect(gameActionCoalesceKey(slice, { type: 'lock', stage: 0 })).toBeUndefined();
        expect(gameActionCoalesceKey(round('present-pop'), { type: 'step', direction: 1 })).toBeUndefined();
        expect(gameActionCoalesceKey(round('garland-gauntlet'), { jump: true })).toBeUndefined();
    });
});
