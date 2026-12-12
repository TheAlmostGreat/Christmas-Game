import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clampEndpoint, createJoystickDriver, CUT_MS, CUT_RESULTS_MS, ENDPOINT_SPEED, endpointError, gingerbreadSlice, moveEndpoint, sliceError, sliceShapes, type SliceState, stepEndpoint } from './gingerbreadSlice';
import { playPreview, PREVIEW_PLAYER_ID, startPreview, tickPreview } from './preview';
import type { Player, Round } from './types';

afterEach(() => { vi.useRealTimers(); });
const sides = [['a', 'b', 'e'], ['c', 'd', 'f']];
const ids = sides.flat();
const players: Player[] = ids.map((id) => ({ id, name: id.toUpperCase(), score: 0, avatarId: null, connected: true }));
const data = (round: Round): SliceState => round.data as SliceState;
const markup = (round: Round, playerId: string): string => renderToStaticMarkup(createElement(gingerbreadSlice.PlayerView, { round, playerId, players, send: vi.fn() }));

describe('3D Gingerbread Slice', () => {
    it('moves an endpoint proportionally while respecting the cutting area and other endpoint', () => {
        expect(moveEndpoint({ x: 0, z: -4 }, { x: 0, z: 4 }, .5, 0)).toEqual({ x: .1, z: -4 });
        const projected = moveEndpoint({ x: 0, z: -3.8 }, { x: 0, z: 4 }, 0, 1)!;
        expect(Math.hypot(projected.x, projected.z)).toBeGreaterThanOrEqual(3.8);
        expect(moveEndpoint({ x: 4.5, z: 0 }, { x: 0, z: 0 }, 1, 0)).toEqual({ x: 4.5, z: 0 });
        expect(moveEndpoint({ x: 4, z: 0 }, { x: 0, z: 0 }, -1, 0)).toBeNull();
    });
    it('measures how far a cut is from a perfect half', () => {
        const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
        expect(sliceError(square, 50, 50)).toBe(0);
        expect(sliceError(square, 25, 25)).toBe(50);
        for (const shape of sliceShapes) {
            expect(endpointError(shape, { x: 0, z: -4 }, { x: 0, z: 4 })).toBeGreaterThan(5);
            expect(endpointError(shape, { x: -4, z: 0 }, { x: 4, z: 0 })).toBeGreaterThan(5);
        }
    });
    it('starts each cut with both endpoints to the side of the gingerbread', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        let round = gingerbreadSlice.createRound(ids, sides);
        const checkStarts = (): void => {
            for (const team of data(round).teams) {
                expect(team.ends).toEqual([{ x: -2.5, z: -4 }, { x: -2.5, z: 4 }]);
                expect(endpointError(sliceShapes[data(round).stage % sliceShapes.length]!, ...team.ends)).toBeGreaterThan(50);
            }
        };
        checkStarts();
        round = gingerbreadSlice.play(round, 'a', { stage: 0, type: 'move', slot: 0, x: 0, z: -4 })!.round;
        vi.advanceTimersByTime(CUT_MS);
        round = gingerbreadSlice.tick!(round, Date.now())!.round;
        vi.advanceTimersByTime(CUT_RESULTS_MS);
        round = gingerbreadSlice.tick!(round, Date.now())!.round;
        checkStarts();
    });
    it('shows only the active pair at each team’s table, including for waiting teammates', () => {
        const round = gingerbreadSlice.createRound(ids, sides);
        const a = markup(round, 'e'), b = markup(round, 'c');
        expect(a).toContain('1: A'); expect(a).toContain('2: B');
        expect(a).not.toContain('1: C'); expect(a).not.toContain('3: E');
        expect(b).toContain('1: C'); expect(b).toContain('2: D');
        expect(b).not.toContain('1: A');
    });
    it('resolves both teams on the shared 15-second deadline and prevents late actions', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        let round = gingerbreadSlice.createRound(ids, sides);
        expect(data(round).deadline).toBe(1000 + CUT_MS);
        round = gingerbreadSlice.play(round, 'a', { stage: 0, type: 'move', slot: 0, x: 1, z: -4 })!.round;
        round = gingerbreadSlice.play(round, 'a', { stage: 0, type: 'lock' })!.round;
        expect(gingerbreadSlice.tick!(round, 1000 + CUT_MS - 1)).toBeNull();
        vi.setSystemTime(1000 + CUT_MS);
        expect(gingerbreadSlice.play(round, 'b', { stage: 0, type: 'lock' })).toBeNull();
        round = gingerbreadSlice.tick!(round, Date.now())!.round;
        expect(data(round).phase).toBe('results');
        expect(data(round).teams.every((team) => team.errors.length === 1)).toBe(true);
        const html = markup(round, 'a');
        expect(html).toContain('Average accuracy'); expect(html).toContain('Awaiting a cut'); expect(html).toContain('%');
        expect(gingerbreadSlice.tick!(round, Date.now() + CUT_RESULTS_MS - 1)).toBeNull();
        round = gingerbreadSlice.tick!(round, Date.now() + CUT_RESULTS_MS)!.round;
        expect(data(round).stage).toBe(1); expect(data(round).deadline).toBe(Date.now() + CUT_RESULTS_MS + CUT_MS);
        expect(data(round).teams.every((team) => team.locked.length === 0)).toBe(true);
    });
    it('finishes early when both pairs lock and awards tied pairs exactly once', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        let round = gingerbreadSlice.createRound(ids, sides);
        for (let stage = 0; stage < 4; stage++) {
            for (const team of data(round).teams) {
                const first = (stage % Math.ceil(team.players.length / 2)) * 2;
                for (const id of new Set([team.players[first]!, team.players[first + 1] ?? team.players[first]!])) {
                    round = gingerbreadSlice.play(round, id, { stage, type: 'lock' })!.round;
                }
            }
            expect(data(round).phase).toBe(stage === 3 ? 'finished' : 'results');
            if (stage < 3) { vi.advanceTimersByTime(CUT_RESULTS_MS); round = gingerbreadSlice.tick!(round, Date.now())!.round; }
        }
        expect(data(round).winners).toEqual([['e'], ['f']]);
        const html = markup(round, 'a');
        expect(html).toContain('Final results'); expect(html).toContain('Winning cutters celebrate'); expect(html).toContain('win in a tie');
        expect(gingerbreadSlice.tick!(round, Date.now() + CUT_MS)).toBeNull();
        expect(gingerbreadSlice.play(round, 'a', { stage: 2, type: 'lock' })).toBeNull();
    });
    it('ranks the better team after a timeout and shows the winning pair to every viewer', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        let round = gingerbreadSlice.createRound(ids, sides);
        round = gingerbreadSlice.play(round, 'a', { stage: 0, type: 'move', slot: 0, x: 4, z: -1 })!.round;
        const firstError = endpointError(sliceShapes[0]!, data(round).teams[0]!.ends[0], data(round).teams[0]!.ends[1]);
        const otherError = endpointError(sliceShapes[0]!, data(round).teams[1]!.ends[0], data(round).teams[1]!.ends[1]);
        expect(firstError).toBeLessThan(otherError);
        let result;
        for (let stage = 0; stage < 4; stage++) {
            vi.advanceTimersByTime(CUT_MS);
            result = gingerbreadSlice.tick!(round, Date.now())!;
            round = result.round;
            if (stage < 3) { vi.advanceTimersByTime(CUT_RESULTS_MS); round = gingerbreadSlice.tick!(round, Date.now())!.round; }
        }
        if (!result) throw new Error('No final result');
        expect(result.placements?.flat(2).sort()).toEqual([...ids].sort());
        expect(data(round).winners).toEqual(result.placements?.[0]);
        for (const id of [...ids, 'late-joiner']) {
            const html = markup(round, id);
            expect(html).toContain('Winning cutters celebrate');
            expect(html).toContain('Final results');
        }
    });
    it('celebrates the actual winning pair rather than the last cutters in an eight-player lobby', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        const groups = [['a', 'b', 'e', 'g'], ['c', 'd', 'f', 'h']];
        let round = gingerbreadSlice.createRound(groups.flat(), groups);
        for (let stage = 0; stage < 4; stage++) {
            const first = (stage % 2) * 2;
            if (stage % 2 === 0) {
                round = gingerbreadSlice.play(round, groups[0]![first]!, { stage, type: 'move', slot: 0, x: 0, z: -4 })!.round;
                round = gingerbreadSlice.play(round, groups[0]![first + 1]!, { stage, type: 'move', slot: 1, x: 0, z: 4 })!.round;
            }
            vi.advanceTimersByTime(CUT_MS);
            round = gingerbreadSlice.tick!(round, Date.now())!.round;
            if (stage < 3) { vi.advanceTimersByTime(CUT_RESULTS_MS); round = gingerbreadSlice.tick!(round, Date.now())!.round; }
        }
        expect(data(round).winners).toEqual([['a', 'b']]);
        const html = markup(round, 'c');
        expect(html).toContain('A &amp; B win!');
        expect(html).toContain('1: A'); expect(html).toContain('2: B');
        expect(html).not.toContain('1: E');
    });
    it('ranks every player once in uneven twelve-player sides', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        const all = Array.from({ length: 12 }, (_, i) => `p${i}`);
        const groups = [all.slice(0, 5), all.slice(5)];
        let round = gingerbreadSlice.createRound(all, groups);
        let result;
        for (let stage = 0; stage < 12; stage++) {
            vi.advanceTimersByTime(CUT_MS);
            result = gingerbreadSlice.tick!(round, Date.now())!;
            round = result.round;
            if (stage < 11) { vi.advanceTimersByTime(CUT_RESULTS_MS); round = gingerbreadSlice.tick!(round, Date.now())!.round; }
        }
        if (!result?.placements) throw new Error('No final placements');
        const ranked = result.placements.flat(2);
        expect(ranked).toHaveLength(12);
        expect([...ranked].sort()).toEqual([...all].sort());
        expect(result.placements.flat().every((competitor) => competitor.length <= 2)).toBe(true);
    });
    it('gives solo teams a computer partner while keeping the computer out of the participant roster', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        let round = gingerbreadSlice.createRound(['a', 'b'], [['a'], ['b']]);
        const side = data(round).teams[0]!;
        expect(side.players).toHaveLength(2);
        expect(side.computerPlayers).toHaveLength(1);
        expect(round.participantIds).toEqual(['a', 'b']);
        expect(gingerbreadSlice.play(round, 'a', { stage: 0, type: 'move', slot: 1, x: 1, z: 4 })).toBeNull();
        round = gingerbreadSlice.play(round, 'a', { stage: 0, type: 'move', slot: 0, x: 1, z: -4 })!.round;
        round = gingerbreadSlice.play(round, 'a', { stage: 0, type: 'lock' })!.round;
        round = gingerbreadSlice.tick!(round, 1050)!.round;
        expect(data(round).teams[0]!.locked).toContain(side.computerPlayers![0]);
        expect(markup(round, 'a')).toContain('Computer player');
        expect(markup(round, 'a')).toContain('computer partner adjusts');
        let preview = startPreview('gingerbread-slice');
        for (let stage = 0; stage < 3; stage++) {
            expect(data(preview.round!).teams.some((team) => team.players.includes(PREVIEW_PLAYER_ID))).toBe(true);
            preview = playPreview(preview, { stage, type: 'lock' });
            if (stage < 2) { vi.advanceTimersByTime(CUT_RESULTS_MS); preview = tickPreview(preview, Date.now()); }
        }
        expect(data(preview.round!).finished).toBe(true); expect(preview.score).toBe(6);
    });
    it('projects drags and taps inside or beyond the table onto the endpoint band instead of ignoring them', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        let round = gingerbreadSlice.createRound(ids, sides);
        round = gingerbreadSlice.play(round, 'a', { stage: 0, type: 'move', slot: 0, x: 0, z: -1 })!.round;
        expect(data(round).teams[0]!.ends[0]).toEqual({ x: 0, z: -3.8 });
        round = gingerbreadSlice.play(round, 'b', { stage: 0, type: 'move', slot: 1, x: 9, z: 0 })!.round;
        expect(data(round).teams[0]!.ends[1]).toEqual({ x: 4.5, z: 0 });
        expect(gingerbreadSlice.play(round, 'b', { stage: 0, type: 'move', slot: 1, x: 1, z: -4 })).toBeNull();
        expect(gingerbreadSlice.play(round, 'a', { stage: 0, type: 'move', slot: 0, x: Number.NaN, z: 0 })).toBeNull();
        expect(clampEndpoint({ x: 0, z: 0 }, { x: 0, z: 1 })).toEqual({ x: 0, z: 3.8 });
    });
    it('moves an endpoint meaningfully with full joystick deflection through the host', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        let round = gingerbreadSlice.createRound(ids, sides);
        const start = data(round).teams[0]!.ends[0];
        let travelled = 0;
        for (let step = 0; step < 20; step++) {
            const [from, other] = data(round).teams[0]!.ends;
            const next = stepEndpoint(from, { x: 0, y: 1 }, 50, other);
            travelled += Math.hypot(next.x - from.x, next.z - from.z);
            round = gingerbreadSlice.play(round, 'a', { stage: 0, type: 'move', slot: 0, x: next.x, z: next.z })!.round;
        }
        const end = data(round).teams[0]!.ends[0];
        expect(travelled).toBeGreaterThan(ENDPOINT_SPEED * .8);
        expect(end.z - start.z).toBeGreaterThan(3);
        expect(Math.hypot(end.x, end.z)).toBeGreaterThanOrEqual(3.8 - 1e-9);
        expect(stepEndpoint(start, { x: 0, y: 0 }, 50, data(round).teams[0]!.ends[1])).toBe(start);
        const other = { x: 0, z: 4 }, near = { x: -3.9, z: 1 };
        expect(stepEndpoint(near, { x: 1, y: 1 }, 1000, other)).toBe(near);
    });
    it('offers the shared joystick only to the current cutters', () => {
        const round = gingerbreadSlice.createRound(ids, sides);
        expect(markup(round, 'a')).toContain('aria-label="Move your end of the cutting line"');
        expect(markup(round, 'e')).not.toContain('Move your end of the cutting line');
    });
    it('sends replaceable absolute moves while held and one final stop move on release', () => {
        const send = vi.fn();
        const driver = createJoystickDriver();
        const ends: [{ x: number; z: number }, { x: number; z: number }] = [{ x: -2.5, z: -4 }, { x: -2.5, z: 4 }];
        driver.setControl({ active: true, stage: 0, slot: 0, ends, send });
        driver.setStick({ x: 1, y: 0 });
        driver.step(100); driver.step(100);
        expect(send).toHaveBeenCalledTimes(2);
        expect(send.mock.calls[1]![0]).toEqual({ stage: 0, type: 'move', slot: 0, x: -1.5, z: -4 });
        driver.setStick({ x: 0, y: 0 });
        expect(send).toHaveBeenCalledTimes(3);
        expect(send.mock.calls[2]![0]).toEqual(send.mock.calls[1]![0]);
        driver.step(100);
        driver.setStick({ x: 0, y: 0 });
        expect(send).toHaveBeenCalledTimes(3);
        driver.setStick({ x: 1, y: 0 });
        driver.setControl({ active: false, stage: 0, slot: 0, ends, send });
        driver.step(100); driver.setStick({ x: 0, y: 0 });
        expect(send).toHaveBeenCalledTimes(3);
    });
});
