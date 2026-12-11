import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { garlandGauntlet, gauntletArena } from './garlandGauntlet';
import { PartyArena } from './PartyArena';
import { playPreview, PREVIEW_PLAYER_ID, startPreview, tickPreview } from './preview';
import type { Round } from './types';

vi.mock('./PartyArena', () => ({ PartyArena: vi.fn(() => null) }));

interface GauntletTestState {
    order: string[]; alive: string[]; startedAt: number; updatedAt: number; finished: boolean; winners: string[];
    positions: Record<string, { x: number; z: number }>; movedAt: Record<string, number>;
    platforms: Record<string, number>;
    jumps: Record<string, number>; knocked: Record<string, { x: number; z: number; at: number }>;
}
const state = (round: Round): GauntletTestState => round.data as GauntletTestState;
const pointAt = (angle: number, radius = 6.2): { x: number; z: number } => ({ x: Math.cos(angle) * radius, z: Math.sin(angle) * radius });
const contactTime = (angle: number, radius = 6.2): number => {
    const contactAngle = angle - Math.asin(.95 / radius), speed = Math.PI / 4, acceleration = .05;
    return 20_000 + 2 * contactAngle / (speed + Math.sqrt(speed ** 2 + 2 * acceleration * contactAngle)) * 1000;
};
const fixture = (positions: Record<string, { x: number; z: number }>): Round => {
    const round = garlandGauntlet.createRound(Object.keys(positions));
    const platforms = Object.fromEntries(Object.entries(positions).map(([id, point]) => [
        id, gauntletArena.platforms.reduce((best, platform, i, all) =>
            Math.hypot(point.x - platform.x, point.z - platform.z) < Math.hypot(point.x - all[best]!.x, point.z - all[best]!.z) ? i : best, 0)
    ]));
    return { ...round, data: { ...state(round), platforms, positions } };
};

describe('Garland Gauntlet arena', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(10_000); });
    afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

    it('counts down from ten before rotation, jumps or eliminations can start', () => {
        const round = garlandGauntlet.createRound(['one', 'two']), data = state(round);
        expect(data.startedAt).toBe(20_000);
        for (let second = 0; second < 10; second++) {
            vi.setSystemTime(10_000 + second * 1000);
            const html = renderToStaticMarkup(createElement(garlandGauntlet.PlayerView, { round, playerId: 'one', send: () => undefined }));
            expect(html).toContain(`aria-label="Game starts in ${10 - second} seconds"`);
            expect(html).toContain(`<strong>${10 - second}</strong>`);
            const arena = vi.mocked(PartyArena).mock.calls.at(-1)![0];
            expect(arena.lines![0]!.to).toEqual({ x: gauntletArena.garlandLength, z: 0 });
            expect(arena.onMove).toBeDefined();
            expect(garlandGauntlet.tick!(round, Date.now())).toBeNull();
            expect(garlandGauntlet.play(round, 'one', { jump: true })).toBeNull();
        }
        vi.setSystemTime(data.startedAt - 151);
        expect(garlandGauntlet.play(round, 'one', { jump: true })).toBeNull();
        vi.setSystemTime(data.startedAt - 1);
        const buffered = garlandGauntlet.play(round, 'one', { jump: true })!;
        expect(state(buffered.round).jumps['one']).toBe(data.startedAt);
        vi.setSystemTime(data.startedAt);
        const html = renderToStaticMarkup(createElement(garlandGauntlet.PlayerView, { round, playerId: 'one', send: () => undefined }));
        expect(html).not.toContain('gauntlet-countdown');
        expect(garlandGauntlet.play(buffered.round, 'one', { jump: true })).toBeNull();
        vi.setSystemTime(data.startedAt + 30);
        renderToStaticMarkup(createElement(garlandGauntlet.PlayerView, { round, playerId: 'one', send: () => undefined }));
        expect(vi.mocked(PartyArena).mock.calls.at(-1)![0].lines![0]!.to.z).toBeGreaterThan(0);
    });

    it('uses the host clock for the same countdown on every client', () => {
        const round = garlandGauntlet.createRound(['one', 'two']);
        vi.setSystemTime(25_000);
        const html = renderToStaticMarkup(createElement(garlandGauntlet.PlayerView, {
            round, playerId: 'one', hostClockOffset: 10_000, send: () => undefined
        }));
        expect(html).toContain('aria-label="Game starts in 5 seconds"');
        expect(vi.mocked(PartyArena).mock.calls.at(-1)![0].lines![0]!.to.z).toBe(0);
    });

    it('lets pointer-down arena taps jump without waiting for release and buffers near-ready taps', () => {
        const round = garlandGauntlet.createRound(['one', 'two']), send = vi.fn(), data = state(round);
        const render = (current = round): void => {
            renderToStaticMarkup(createElement(garlandGauntlet.PlayerView, { round: current, playerId: 'one', send }));
        };
        render();
        const arena = vi.mocked(PartyArena).mock.calls.at(-1)![0];
        expect(arena.tapOnPointerDown).toBe(true);
        arena.onTap!();
        expect(send).not.toHaveBeenCalled();
        vi.setSystemTime(data.startedAt - 100);
        render();
        vi.mocked(PartyArena).mock.calls.at(-1)![0].onTap!();
        expect(send).toHaveBeenCalledExactlyOnceWith({ jump: true });
        send.mockClear();
        vi.setSystemTime(data.startedAt);
        render();
        vi.mocked(PartyArena).mock.calls.at(-1)![0].onTap!();
        expect(send).toHaveBeenCalledExactlyOnceWith({ jump: true });
        const jumped = garlandGauntlet.play(round, 'one', { jump: true })!.round;
        send.mockClear();
        render(jumped);
        vi.mocked(PartyArena).mock.calls.at(-1)![0].onTap!();
        expect(send).not.toHaveBeenCalled();
        render({ ...round, data: { ...data, alive: ['two'] } });
        expect(vi.mocked(PartyArena).mock.calls.at(-1)![0].onTap).toBeUndefined();
    });

    it('balances every supported player count across four distinct roomy platforms', () => {
        expect(gauntletArena.platforms).toHaveLength(4);
        for (const [i, platform] of gauntletArena.platforms.entries()) {
            expect(platform.radius).toBeGreaterThan(3);
            for (const other of gauntletArena.platforms.slice(i + 1)) {
                expect(Math.hypot(platform.x - other.x, platform.z - other.z)).toBeGreaterThan(platform.radius + other.radius);
            }
        }
        for (let count = 2; count <= 12; count++) {
            const data = state(garlandGauntlet.createRound(Array.from({ length: count }, (_, i) => `p${i}`)));
            const counts = gauntletArena.platforms.map((_, i) => Object.values(data.platforms).filter((platform) => platform === i).length);
            expect(Math.max(...counts) - Math.min(...counts)).toBeLessThanOrEqual(1);
            if (count === 12) expect(counts).toEqual([3, 3, 3, 3]);
            for (const id of data.order) {
                const platform = gauntletArena.platforms[data.platforms[id]!]!, point = data.positions[id]!;
                expect(platform.radius - gauntletArena.playerRadius - Math.hypot(point.x - platform.x, point.z - platform.z)).toBeGreaterThan(.8);
            }
        }
    });

    it('randomizes platform seats independently of tournament teams', () => {
        const ids = Array.from({ length: 12 }, (_, i) => `p${i}`);
        const random = vi.spyOn(Math, 'random').mockReturnValue(0);
        const data = state(garlandGauntlet.createRound(ids, [ids.slice(0, 6), ids.slice(6)]));
        const regrouped = state(garlandGauntlet.createRound(ids, [ids.filter((_, i) => i % 2 === 0), ids.filter((_, i) => i % 2 !== 0)]));
        expect(data.platforms).toEqual(regrouped.platforms);
        for (let platform = 0; platform < 4; platform++) {
            const occupants = ids.filter((id) => data.platforms[id] === platform);
            expect(occupants).toHaveLength(3);
            expect(occupants.some((id) => ids.indexOf(id) < 6)).toBe(true);
            expect(occupants.some((id) => ids.indexOf(id) >= 6)).toBe(true);
        }
        random.mockReturnValue(.999);
        expect(state(garlandGauntlet.createRound(ids)).platforms).not.toEqual(data.platforms);
        expect(ids).toEqual(Array.from({ length: 12 }, (_, i) => `p${i}`));
    });

    it('does not give players platform uniforms that imply teams', () => {
        const round = garlandGauntlet.createRound(Array.from({ length: 12 }, (_, i) => `p${i}`)), data = state(round);
        const html = renderToStaticMarkup(createElement(garlandGauntlet.PlayerView, { round, playerId: data.order[0]!, send: () => undefined }));
        expect(html).toContain('everyone competes individually');
        const actors = vi.mocked(PartyArena).mock.calls.at(-1)![0].actors;
        for (let platform = 0; platform < 4; platform++) {
            const occupants = actors.filter((actor) => data.platforms[actor.id] === platform);
            expect(new Set(occupants.map((actor) => actor.color)).size).toBe(3);
        }
    });

    it('allows walking around the assigned platform but rejects edges, gaps and platform hopping', () => {
        let round = garlandGauntlet.createRound(['one', 'two']);
        const id = state(round).order[0]!, platform = gauntletArena.platforms[state(round).platforms[id]!]!;
        const edge = platform.radius - gauntletArena.playerRadius;
        for (let step = 1; step <= 4; step++) {
            vi.advanceTimersByTime(110);
            round = garlandGauntlet.play(round, id, { move: { x: platform.x + step * .6, z: platform.z } })!.round;
        }
        expect(state(round).positions[id]!.x - platform.x).toBeCloseTo(2.4);
        vi.advanceTimersByTime(110);
        round = garlandGauntlet.play(round, id, { move: { x: platform.x + edge, z: platform.z } })!.round;
        vi.advanceTimersByTime(110);
        for (const move of [
            { x: platform.x + edge + .01, z: platform.z }, { x: platform.x + edge, z: platform.z + .2 },
            { x: 0, z: 0 }, gauntletArena.platforms[1]!, { x: platform.x, z: platform.z }
        ]) expect(garlandGauntlet.play(round, id, { move })).toBeNull();
        round = garlandGauntlet.play(round, id, { move: { x: platform.x + edge - .3, z: platform.z + .3 } })!.round;
        expect(state(round).positions[id]!.z).toBeCloseTo(platform.z + .3);
    });

    it('lets all twelve players take their first walking step in every cardinal direction', () => {
        const round = garlandGauntlet.createRound(Array.from({ length: 12 }, (_, i) => `p${i}`)), data = state(round);
        for (const id of data.order) {
            const send = vi.fn(), from = data.positions[id]!;
            renderToStaticMarkup(createElement(garlandGauntlet.PlayerView, { round, playerId: id, send }));
            const arena = vi.mocked(PartyArena).mock.calls.at(-1)![0];
            for (const direction of [{ x: 1, z: 0 }, { x: -1, z: 0 }, { x: 0, z: 1 }, { x: 0, z: -1 }]) {
                const target = { x: from.x + direction.x * .3, z: from.z + direction.z * .3 };
                send.mockClear();
                arena.onMove!(target);
                expect(send).toHaveBeenCalledOnce();
                expect(send).toHaveBeenCalledWith({ move: target });
                const moved = garlandGauntlet.play(round, id, { move: target });
                expect(moved).not.toBeNull();
                expect(state(moved!.round).positions[id]).toEqual(target);
            }
        }
    });

    it('sweeps the full playable boundary of every platform with the rendered garland thickness', () => {
        for (const [i, platform] of gauntletArena.platforms.entries()) {
            expect(Math.hypot(platform.x, platform.z) + platform.radius).toBeLessThan(gauntletArena.garlandLength);
            for (let sample = 0; sample < 24; sample++) {
                const offset = pointAt(sample * Math.PI / 12, platform.radius - gauntletArena.playerRadius);
                const point = { x: platform.x + offset.x, z: platform.z + offset.z };
                const angle = (Math.atan2(point.z, point.x) + Math.PI * 2) % (Math.PI * 2);
                const contact = contactTime(angle, Math.hypot(point.x, point.z));
                const original = fixture({ one: point, two: gauntletArena.platforms[(i + 1) % 4]! });
                const round = { ...original, data: { ...state(original), updatedAt: contact - 2 } };
                const hit = garlandGauntlet.tick!(round, contact + 1)!;
                expect(state(hit.round).knocked['one']!.at).toBeCloseTo(contact);
                expect(state(hit.round).winners).toEqual(['two']);
            }
        }
        const round = garlandGauntlet.createRound(['one', 'two']);
        renderToStaticMarkup(createElement(garlandGauntlet.PlayerView, { round, playerId: 'one', send: () => undefined }));
        const arena = vi.mocked(PartyArena).mock.calls.at(-1)![0], line = arena.lines![0]!;
        expect(line.kind).toBe('garland');
        expect(line.width).toBe(.8);
        expect(Math.hypot(line.to.x - line.from.x, line.to.z - line.from.z)).toBeCloseTo(10);
        expect(arena.size).toBe(10);
        expect(arena.platforms).toEqual(gauntletArena.platforms);
    });

    it('uses the same platform boundaries for client controls and permits movement during a jump', () => {
        const round = garlandGauntlet.createRound(['one', 'two']), id = state(round).order[0]!;
        const send = vi.fn(), data = state(round), from = data.positions[id]!, platform = gauntletArena.platforms[data.platforms[id]!]!;
        renderToStaticMarkup(createElement(garlandGauntlet.PlayerView, { round, playerId: id, send }));
        const arena = vi.mocked(PartyArena).mock.calls.at(-1)![0];
        arena.onMove!({ x: platform.x + platform.radius - gauntletArena.playerRadius + .1, z: platform.z });
        expect(send).not.toHaveBeenCalled();
        arena.onMove!({ x: from.x + .3, z: from.z });
        expect(send).toHaveBeenCalledWith({ move: { x: from.x + .3, z: from.z } });
        vi.setSystemTime(data.startedAt);
        const jumped = garlandGauntlet.play(round, id, { jump: true })!.round;
        const moved = garlandGauntlet.play(jumped, id, { move: { x: from.x + .3, z: from.z } })!.round;
        expect(state(moved).positions[id]!.x).toBeCloseTo(from.x + .3);
        expect(state(moved).jumps[id]).toBe(data.startedAt);
    });

    it('keeps players on a shared platform from walking through each other', () => {
        const round = garlandGauntlet.createRound(Array.from({ length: 12 }, (_, i) => `p${i}`));
        const data = state(round), id = data.order[0]!, from = data.positions[id]!, neighbor = data.positions[data.order[4]!]!;
        const distance = Math.hypot(neighbor.x - from.x, neighbor.z - from.z);
        const dx = (neighbor.x - from.x) / distance, dz = (neighbor.z - from.z) / distance;
        const step = distance - gauntletArena.playerRadius * 2 + .1;
        const blocked = { x: from.x + dx * step, z: from.z + dz * step };
        expect(garlandGauntlet.play(round, id, { move: blocked })).toBeNull();
        const sideways = { x: from.x - dz * .3, z: from.z + dx * .3 };
        expect(state(garlandGauntlet.play(round, id, { move: sideways })!.round).positions[id]).toEqual(sideways);
    });

    it('supports twelve individual seats and validates movement, players and jump actions', () => {
        expect(() => garlandGauntlet.createRound(['one'])).toThrow('2 to 12');
        expect(() => garlandGauntlet.createRound(['one', 'one'])).toThrow('2 to 12');
        expect(() => garlandGauntlet.createRound(Array.from({ length: 13 }, (_, i) => `${i}`))).toThrow('2 to 12');
        const ids = Array.from({ length: 12 }, (_, i) => `p${i}`);
        const round = garlandGauntlet.createRound(ids), data = state(round), id = data.order[0]!, from = data.positions[id]!;
        expect(data.alive).toHaveLength(12);
        for (const [i, a] of Object.values(data.positions).entries()) for (const b of Object.values(data.positions).slice(i + 1)) {
            expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(.9);
        }
        expect(garlandGauntlet.mode).toBeUndefined();
        expect(garlandGauntlet.addPlayer(round, 'late')).toBe(round);
        for (const move of [{ x: Infinity, z: 0 }, { x: 7, z: 0 }, { x: 0, z: 0 }, data.positions[data.order[1]!]!]) {
            expect(garlandGauntlet.play(round, id, { move })).toBeNull();
        }
        expect(garlandGauntlet.play(round, 'outsider', { jump: true })).toBeNull();
        expect(garlandGauntlet.play(round, id, { jump: true })).toBeNull();
        const moved = garlandGauntlet.play(round, id, { move: { x: from.x * 1.1, z: from.z * 1.1 } })!.round;
        expect(garlandGauntlet.play(moved, id, { move: from })).toBeNull();
        vi.setSystemTime(data.startedAt);
        const jumped = garlandGauntlet.play(moved, id, { jump: true })!.round;
        expect(garlandGauntlet.play(jumped, id, { jump: true })).toBeNull();
        expect(garlandGauntlet.play(jumped, id, { dodge: 'duck' })).toBeNull();
        expect(garlandGauntlet.play(jumped, id, { jump: 'true' })).toBeNull();
    });

    it('rotates through multiple revolutions without pauses, accelerates and allows later jumps', () => {
        let round = fixture({ one: pointAt(Math.PI), two: pointAt(Math.PI * 1.5) });
        const first = contactTime(Math.PI), second = contactTime(Math.PI + Math.PI * 2), third = contactTime(Math.PI + Math.PI * 4);
        expect(third - second).toBeLessThan(second - first);
        expect(second - first).toBeGreaterThan(5_000);
        expect(first).toBeGreaterThan(4_000);
        const angles = Array.from({ length: 9 }, (_, cycle) => [Math.PI + cycle * Math.PI * 2, Math.PI * 1.5 + cycle * Math.PI * 2]).flat();
        const jumps = angles.map((angle, i) => ({
            id: i % 2 ? 'two' : 'one', at: contactTime(angle) - 300
        })).sort((a, b) => a.at - b.at);
        for (const jump of jumps) {
            vi.setSystemTime(jump.at);
            round = garlandGauntlet.play(round, jump.id, { jump: true })!.round;
            round = garlandGauntlet.tick!(round, jump.at + 100)!.round;
            expect(state(round).alive).toHaveLength(2);
            expect(state(round).finished).toBe(false);
        }
        round = garlandGauntlet.tick!(round, jumps.at(-1)!.at + 600)!.round;
        expect(state(round).alive).toHaveLength(2);
        expect(state(round).updatedAt).toBeGreaterThan(second);
        expect(state(round).jumps['one']).toBe(Math.trunc(jumps.at(-2)!.at));
    });

    it('launches missed players off and finishes at the last standing player, not the end of a revolution', () => {
        const round = fixture({ one: pointAt(1), two: pointAt(3), three: pointAt(5) });
        const first = garlandGauntlet.tick!(round, contactTime(1) + 1)!;
        expect(state(first.round).alive.sort()).toEqual(['three', 'two']);
        expect(state(first.round).knocked['one']!.at).toBeCloseTo(contactTime(1));
        expect(first.awards).toBeUndefined();
        const result = garlandGauntlet.tick!(first.round, contactTime(3) + 1)!;
        expect(state(result.round).finished).toBe(true);
        expect(state(result.round).winners).toEqual(['three']);
        expect(state(result.round).updatedAt).toBeCloseTo(contactTime(3));
        expect(result.placements).toEqual([[['three']], [['two']], [['one']]]);
        expect(result.awards).toEqual({ one: 1, two: 1, three: 5 });
        expect(garlandGauntlet.tick!(result.round, 100_000)).toBeNull();
        vi.setSystemTime(contactTime(3) + 500);
        const html = renderToStaticMarkup(createElement(garlandGauntlet.PlayerView, { round: result.round, playerId: 'three', send: () => undefined }));
        expect(html).toContain('You win!');
        expect(html).not.toContain('Duck');
        const arena = vi.mocked(PartyArena).mock.calls.at(-1)![0], launched = arena.actors.find((actor) => actor.id === 'two')!;
        expect(Math.hypot(launched.x, launched.z)).toBeGreaterThan(gauntletArena.garlandLength);
        expect(launched.y).toBeLessThan(0);
        expect(arena.lines![0]!.y).toBe(.45);
        expect(arena.platforms).toEqual(gauntletArena.platforms);
        expect(arena.floorRadius).toBeUndefined();
        expect(arena.walking).toBe(true);
        expect(garlandGauntlet.play(result.round, 'three', { jump: true })).toBeNull();
    });

    it('handles delayed ticks chronologically and does not eliminate the winner later in the same tick', () => {
        const round = fixture({ one: pointAt(1), two: pointAt(3), three: pointAt(5) });
        const delayed = garlandGauntlet.tick!(round, 100_000)!;
        expect(state(delayed.round).alive).toEqual(['three']);
        expect(state(delayed.round).updatedAt).toBeCloseTo(contactTime(3));
        const incremental = garlandGauntlet.tick!(garlandGauntlet.tick!(round, contactTime(1) + 1)!.round, contactTime(3) + 1)!;
        expect(delayed).toEqual(incremental);
    });

    it('checks jump timing and catches a landing while the bar still overlaps', () => {
        const original = fixture({ one: pointAt(3 * Math.PI / 4, 4.2), two: pointAt(5) }), contact = contactTime(3 * Math.PI / 4, 4.2);
        vi.setSystemTime(contact - 300);
        const safe = garlandGauntlet.play(original, 'one', { jump: true })!.round;
        expect(state(garlandGauntlet.tick!(safe, contact + 200)!.round).alive).toHaveLength(2);
        vi.setSystemTime(contact - 750);
        const early = garlandGauntlet.play(original, 'one', { jump: true })!.round;
        expect(state(garlandGauntlet.tick!(early, contact + 200)!.round).knocked['one']!.at).toBeCloseTo(Math.trunc(contact - 750) + 800.001);
        vi.setSystemTime(contact - 50);
        const late = garlandGauntlet.play(original, 'one', { jump: true })!.round;
        expect(state(garlandGauntlet.tick!(late, contact + 200)!.round).knocked['one']!.at).toBeCloseTo(contact);
    });

    it('detects collisions on later revolutions across the angle wrap', () => {
        const original = fixture({ one: pointAt(Math.PI / 4), two: pointAt(5) });
        const round = { ...original, data: { ...state(original), updatedAt: contactTime(Math.PI * 2 - .1) } };
        const hit = contactTime(Math.PI * 2 + Math.PI / 4);
        const result = garlandGauntlet.tick!(round, hit + 1)!;
        expect(state(result.round).knocked['one']!.at).toBeCloseTo(hit);
        expect(state(result.round).winners).toEqual(['two']);
    });

    it('cannot escape a past collision with a late move or jump', () => {
        const round = fixture({ one: pointAt(1), two: pointAt(5) });
        vi.setSystemTime(contactTime(1) + 1);
        for (const action of [{ jump: true }, { move: pointAt(1.1) }]) {
            const result = garlandGauntlet.play(round, 'one', action)!;
            expect(state(result.round).winners).toEqual(['two']);
            expect(result.placements).toEqual([[['two']], [['one']]]);
        }
    });

    it('knocks off players moving through the bar rather than treating it as a wall', () => {
        const angle = Math.PI / 4;
        const round = fixture({ one: pointAt(angle + .16), two: pointAt(5) });
        const at = contactTime(angle + Math.asin(.95 / 6.2));
        vi.setSystemTime(at);
        const hit = garlandGauntlet.play(round, 'one', { move: pointAt(angle - .08) })!;
        expect(state(hit.round).winners).toEqual(['two']);
        expect(state(hit.round).knocked['one']!.at).toBe(Math.trunc(at));
        expect(garlandGauntlet.play(hit.round, 'one', { move: pointAt(.2) })).toBeNull();
    });

    it('ties genuinely simultaneous final collisions', () => {
        const one = { x: -3 - .95 * Math.SQRT2, z: 3 }, two = { x: -4.5 - .95 * Math.SQRT2, z: 4.5 };
        const round = fixture({ one, two });
        const contact = contactTime(Math.atan2(one.z, one.x), Math.hypot(one.x, one.z));
        const hit = garlandGauntlet.tick!(round, contact + 1)!;
        expect(state(hit.round).alive).toEqual([]);
        expect(state(hit.round).winners.sort()).toEqual(['one', 'two']);
        expect(hit.awards).toEqual({ one: 2, two: 2 });
        expect(hit.placements).toHaveLength(1);
        expect(hit.placements![0]!.map((competitor) => competitor[0]).sort()).toEqual(['one', 'two']);
    });

    it('finishes a twelve-player local preview with repeatable bot jumps', () => {
        let preview = startPreview('garland-gauntlet'), jumpCount = 0;
        expect(state(preview.round!).order).toHaveLength(12);
        for (let i = 0; i < 1_200; i++) {
            vi.advanceTimersByTime(100);
            preview = tickPreview(preview, Date.now());
            if (state(preview.round!).finished) break;
            const action = garlandGauntlet.previewBotAction!(preview.round!, PREVIEW_PLAYER_ID);
            if (action) { preview = playPreview(preview, action); jumpCount++; }
        }
        expect(jumpCount).toBeGreaterThan(1);
        expect(state(preview.round!).finished).toBe(true);
        expect(state(preview.round!).alive.length).toBeLessThanOrEqual(1);
    });
});
