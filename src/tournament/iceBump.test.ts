import { afterEach, describe, expect, it, vi } from 'vitest';
import { aimToWorld, limitAim, pullToAim, wingFlapsPerSecond } from './iceMath';
import { AIM_MS, iceBump, iceState, SLIDE_MS } from './iceBump';
import { PREVIEW_PLAYER_ID, playPreview, startPreview, tickPreview } from './preview';

afterEach(() => { vi.useRealTimers(); });

describe('simultaneous penguin slides', () => {
    it('flaps faster near the current rink edge and caps the speed outside it', () => {
        const center = wingFlapsPerSecond(0, 0, 5);
        const halfway = wingFlapsPerSecond(3, 4, 10);
        const edge = wingFlapsPerSecond(3, 4, 5);
        expect(halfway).toBeGreaterThan(center);
        expect(edge).toBeGreaterThan(halfway);
        expect(wingFlapsPerSecond(6, 8, 5)).toBe(edge);
        expect(wingFlapsPerSecond(3, 4, 10)).toBeLessThan(wingFlapsPerSecond(3, 4, 6));
    });

    it('launches opposite to the drag, relative to the camera', () => {
        const near = (actual: { x: number; z: number }, x: number, z: number): void => {
            expect(actual.x).toBeCloseTo(x); expect(actual.z).toBeCloseTo(z);
        };
        near(pullToAim(0, 50), 0, .5);
        near(pullToAim(-100, 0), 1, 0);
        near(pullToAim(300, -400), -.6, -.8);
        near(pullToAim(0, 0), 0, 0);
        near(limitAim({ x: 1, z: 1 }), Math.SQRT1_2, Math.SQRT1_2);
        // Camera looks toward -z, so forward is -z and right is +x.
        near(aimToWorld({ x: 0, z: -1 }, { x: 0, z: 1 }), 0, -1);
        near(aimToWorld({ x: 0, z: -1 }, { x: 1, z: 0 }), 1, 0);
        // Camera looks toward +x, so right is +z.
        near(aimToWorld({ x: 1, z: 0 }, { x: 1, z: 0 }), 0, 1);
    });

    it('locks each valid move only once and waits for the host deadline', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        const round = iceBump.createPreviewRound!(['a', 'b', 'c', 'd']);
        expect(iceState(round).deadline).toBe(1000 + AIM_MS);
        expect(iceBump.play(round, 'a', { turn: 1, x: 0, z: 1 })).toBeNull();
        expect(iceBump.play(round, 'a', { turn: 0, x: 2, z: 0 })).toBeNull();
        expect(iceBump.play(round, 'a', { turn: 0, x: NaN, z: 0 })).toBeNull();
        const a = iceBump.play(round, 'a', { turn: 0, x: 0, z: .5 })!.round;
        const b = iceBump.play(a, 'b', { turn: 0, x: -.5, z: 0 })!.round;
        expect(iceBump.play(b, 'a', { turn: 0, x: 0, z: 0 })).toBeNull();
        expect(iceBump.tick!(b, 1000 + AIM_MS - 1)).toBeNull();
        vi.setSystemTime(1000 + AIM_MS);
        expect(iceBump.play(b, 'c', { turn: 0, x: 0, z: 1 })).toBeNull();
        const slide = iceBump.tick!(b, Date.now())!.round;
        const state = iceState(slide);
        expect(state.phase).toBe('slide');
        expect(state.frames.length).toBeGreaterThan(1);
        expect(state.frames.at(-1)).toEqual(state.players);
        expect(state.players['a']!.z).toBeGreaterThan(-3);
        expect(state.players['b']!.x).toBeLessThan(3);
        expect(state.players['c']).toEqual({ x: 0, z: 3, alive: true });
        expect(iceBump.tick!(slide, Date.now() + SLIDE_MS - 1)).toBeNull();
    });

    it('resolves collisions and awards a winner only once', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        const original = iceBump.createPreviewRound!(['a', 'b', 'c', 'd']);
        const data = iceState(original);
        const round = { ...original, data: { ...data, players: {
            a: { x: 0, z: 0, alive: true }, b: { x: 1.2, z: 0, alive: true },
            c: { x: 0, z: 0, alive: false }, d: { x: 0, z: 0, alive: false }
        } } };
        const locked = iceBump.play(round, 'a', { turn: 0, x: 1, z: 0 })!.round;
        const slide = iceBump.tick!(locked, AIM_MS)!.round;
        expect(iceState(slide).players['b']!.x).toBeGreaterThan(1.2);
        const result = iceBump.tick!(slide, AIM_MS + SLIDE_MS)!;
        expect(iceState(result.round).phase).toBe('finished');
        expect(result.awards).toEqual({ a: 5, b: 1, c: 1, d: 1 });
        expect(iceBump.tick!(result.round, AIM_MS * 10)).toBeNull();
    });

    it('fills preview with bots, waits for the clock, then advances the next round', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        let preview = startPreview('ice-bump');
        expect(Object.keys(iceState(preview.round!).moves)).toHaveLength(3);
        preview = playPreview(preview, { turn: 0, x: 0, z: 0 });
        expect(iceState(preview.round!).moves[PREVIEW_PLAYER_ID]).toEqual({ x: 0, z: 0 });
        vi.setSystemTime(1000 + AIM_MS);
        preview = tickPreview(preview, Date.now());
        expect(iceState(preview.round!).phase).toBe('slide');
        vi.setSystemTime(1000 + AIM_MS + SLIDE_MS);
        preview = tickPreview(preview, Date.now());
        expect(iceState(preview.round!).turn).toBe(1);
    });
});
