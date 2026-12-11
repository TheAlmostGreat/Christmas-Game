import { describe, expect, it, vi } from 'vitest';
import { createArenaGestures } from './arenaGestures';

const point = (clientX: number, clientY: number, pointerId = 1): Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'button' | 'isPrimary'> =>
    ({ clientX, clientY, pointerId, button: 0, isPrimary: true });
const setup = (tapEnabled = true): {
    controls: { canTap: () => boolean; tap: ReturnType<typeof vi.fn>; move: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> };
    gesture: ReturnType<typeof createArenaGestures>;
} => {
    const controls = { canTap: () => tapEnabled, tap: vi.fn(), move: vi.fn(), stop: vi.fn() };
    return { controls, gesture: createArenaGestures(controls) };
};

describe('arena pointer gestures', () => {
    it('jumps once on a tap with small finger jitter without moving', () => {
        const { controls, gesture } = setup();
        expect(gesture.down(point(100, 100))).toBe(true);
        gesture.move(point(104, 102));
        gesture.up(point(104, 102));
        gesture.up(point(104, 102));
        expect(controls.tap).toHaveBeenCalledOnce();
        expect(controls.move).not.toHaveBeenCalled();
    });

    it('fires opt-in taps on pointer down without firing them again on release', () => {
        const controls = { canTap: () => true, tap: vi.fn(), move: vi.fn(), stop: vi.fn(), tapOnPointerDown: true };
        const gesture = createArenaGestures(controls);
        expect(gesture.down(point(100, 100))).toBe(true);
        expect(controls.tap).toHaveBeenCalledOnce();
        gesture.up(point(100, 100));
        expect(controls.tap).toHaveBeenCalledOnce();
    });

    it('moves during a drag, stops on release and never turns a drag back into a tap', () => {
        const { controls, gesture } = setup();
        gesture.down(point(100, 100));
        gesture.move(point(120, 110));
        gesture.move(point(100, 100));
        expect(controls.move).toHaveBeenCalledTimes(2);
        controls.stop.mockClear();
        gesture.up(point(100, 100));
        gesture.move(point(140, 110));
        expect(controls.stop).toHaveBeenCalledOnce();
        expect(controls.move).toHaveBeenCalledTimes(2);
        expect(controls.tap).not.toHaveBeenCalled();
    });

    it('ignores secondary touches and cancels interrupted gestures without jumping', () => {
        const { controls, gesture } = setup();
        expect(gesture.down({ ...point(100, 100), isPrimary: false })).toBe(false);
        expect(gesture.down({ ...point(100, 100), button: 2 })).toBe(false);
        gesture.down(point(100, 100));
        expect(gesture.down(point(200, 200, 2))).toBe(false);
        gesture.move(point(200, 200, 2));
        gesture.up(point(100, 100, 2));
        gesture.cancel(point(100, 100));
        gesture.up(point(100, 100));
        expect(controls.tap).not.toHaveBeenCalled();
        expect(controls.move).not.toHaveBeenCalled();
        expect(gesture.down(point(100, 100))).toBe(true);
    });

    it('does not jump after a large release displacement or when controls become inactive', () => {
        const { controls, gesture } = setup();
        gesture.down(point(100, 100));
        gesture.up(point(140, 100));
        gesture.down(point(100, 100));
        controls.canTap = () => false;
        gesture.up(point(100, 100));
        expect(controls.tap).not.toHaveBeenCalled();
    });

    it('preserves tap-to-move behavior for games without a jump gesture', () => {
        const { controls, gesture } = setup(false);
        gesture.down(point(100, 100));
        gesture.move(point(101, 100));
        gesture.up(point(101, 100));
        expect(controls.move).toHaveBeenCalledTimes(2);
        expect(controls.tap).not.toHaveBeenCalled();
        expect(controls.stop).not.toHaveBeenCalled();
    });
});
