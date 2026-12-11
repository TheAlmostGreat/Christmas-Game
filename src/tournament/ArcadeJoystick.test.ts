import { describe, expect, it } from 'vitest';
import { joystickVector } from './ArcadeJoystick';

describe('arcade joystick vector', () => {
    it('ignores small movements and zero-sized controls', () => {
        expect(joystickVector(3, 4, 100)).toEqual({ x: 0, y: 0 });
        expect(joystickVector(10, 10, 0)).toEqual({ x: 0, y: 0 });
    });

    it('preserves analog displacement and treats up as negative', () => {
        expect(joystickVector(30, -40, 100)).toEqual({ x: .3, y: -.4 });
    });

    it('clamps diagonal movement to the unit circle', () => {
        const vector = joystickVector(300, -400, 100);
        expect(vector.x).toBeCloseTo(.6);
        expect(vector.y).toBeCloseTo(-.8);
        expect(Math.hypot(vector.x, vector.y)).toBeCloseTo(1);
    });
});
