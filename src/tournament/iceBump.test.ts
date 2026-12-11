import { afterEach, describe, expect, it, vi } from 'vitest';
import { aimToWorld, joystickAim, limitAim, pullToAim, skyAt, wingFlapsPerSecond } from './iceMath';
import { AIM_MS, ARROW_MS, iceBump, iceState, MAX_PLAYERS, SLIDE_MS } from './iceBump';
import { PREVIEW_PLAYER_ID, playPreview, startPreview, tickPreview } from './preview';

afterEach(() => { vi.useRealTimers(); });

describe('simultaneous penguin slides', () => {
    it('maps joystick up to a forward camera-relative launch', () => {
        expect(aimToWorld({ x: 0, z: -1 }, joystickAim(.5, -.8))).toEqual({ x: .5, z: -.8 });
    });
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
        expect(iceBump.tick!(slide, Date.now() + ARROW_MS + SLIDE_MS - 1)).toBeNull();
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
        const result = iceBump.tick!(slide, AIM_MS + ARROW_MS + SLIDE_MS)!;
        expect(iceState(result.round).phase).toBe('finished');
        expect(result.awards).toEqual({ a: 5, b: 1, c: 1, d: 1 });
        expect(result.placements).toEqual([[['a']], [['b']], [['c'], ['d']]]);
        expect(iceBump.tick!(result.round, AIM_MS * 10)).toBeNull();
    });

    it('accepts 2 to 12 distinct players spaced around a larger rink', () => {
        const ids = Array.from({ length: MAX_PLAYERS }, (_, i) => `p${i}`);
        expect(() => iceBump.createRound(['a'])).toThrow('2 to 12');
        expect(() => iceBump.createRound([...ids, 'extra'])).toThrow('2 to 12');
        expect(() => iceBump.createRound(['a', 'a'])).toThrow('2 to 12');
        const data = iceState(iceBump.createRound(ids));
        expect(data.radius).toBeGreaterThanOrEqual(10);
        const spots = Object.values(data.players);
        for (const [i, a] of spots.entries()) for (const b of spots.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(3);
        expect(spots.every((p) => Math.hypot(p.x, p.z) < data.radius - 1)).toBe(true);
    });

    it('slides as soon as every penguin still on the ice has locked in', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        const original = iceBump.createPreviewRound!(['a', 'b', 'c']);
        const data = iceState(original);
        const round = { ...original, data: { ...data, players: { ...data.players, c: { ...data.players['c']!, alive: false } } } };
        const a = iceBump.play(round, 'a', { turn: 0, x: 0, z: .5 })!.round;
        expect(iceBump.tick!(a, 1001)).toBeNull();
        const both = iceBump.play(a, 'b', { turn: 0, x: 0, z: 0 })!.round;
        expect(iceState(iceBump.tick!(both, 1001)!.round).phase).toBe('slide');
    });

    it('fills preview with 11 computers and slides once you lock in', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        let preview = startPreview('ice-bump');
        expect(iceState(preview.round!).order).toHaveLength(MAX_PLAYERS);
        expect(Object.keys(iceState(preview.round!).moves)).toHaveLength(MAX_PLAYERS - 1);
        expect(tickPreview(preview, Date.now())).toBe(preview);
        preview = playPreview(preview, { turn: 0, x: 0, z: 0 });
        expect(iceState(preview.round!).moves[PREVIEW_PLAYER_ID]).toEqual({ x: 0, z: 0 });
        preview = tickPreview(preview, Date.now());
        expect(iceState(preview.round!).phase).toBe('slide');
        vi.setSystemTime(1000 + ARROW_MS + SLIDE_MS);
        preview = tickPreview(preview, Date.now());
        expect(iceState(preview.round!).turn).toBe(1);
    });
});

describe('time-of-day sky', () => {
    const blue = (color: number): number => (color & 255) - (color >> 16);
    it('goes from light blue by day to golden at sunset to dark at night', () => {
        const noon = skyAt(12), sunset = skyAt(18), midnight = skyAt(0);
        expect(blue(noon.horizon)).toBeGreaterThan(0);
        expect(sunset.horizon >> 16).toBeGreaterThan(sunset.horizon & 255);
        expect(midnight.zenith).toBeLessThan(noon.zenith);
        expect(skyAt(6).horizon).toBe(sunset.horizon);
        expect(skyAt(24)).toEqual(midnight);
        for (const palette of [noon, sunset, midnight]) expect(palette.light.y).toBeGreaterThan(.2);
    });
});
