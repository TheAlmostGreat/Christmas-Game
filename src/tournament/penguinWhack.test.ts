import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CELLS, GOLDEN_VISIBLE_MS, HIT_GRACE_MS, LATENCY_ALLOWANCE_MS, PENGUIN_VISIBLE_MS, PORTRAIT_VISIBLE_MS, ROUND_MS, SWING_COOLDOWN_MS, type WhackState, penguinWhack, spawnAt, visibleMs, whackSchedule } from './penguinWhack';
import { PREVIEW_PLAYER_ID, startPreview, tickPreview } from './preview';
import type { Round } from './types';

const data = (round: { data: unknown }): WhackState => round.data as WhackState;
const withSeed = (round: Round, seed: string): Round => ({ ...round, data: { ...data(round), seed } });

describe('Penguin Whack', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(10_000); });
    afterEach(() => { vi.useRealTimers(); });

    it('derives the same non-overlapping schedule on every client and scales it with players', () => {
        const small = whackSchedule('seed', 2), large = whackSchedule('seed', 12);
        expect(whackSchedule('seed', 2)).toEqual(small);
        expect(large.length).toBeGreaterThan(small.length * 2);
        for (const schedule of [small, large]) {
            expect(schedule.some((spawn) => spawn.kind === 'portrait')).toBe(true);
            const penguins = schedule.filter((spawn) => spawn.kind !== 'portrait').length;
            expect(penguins).toBeGreaterThan(schedule.length - penguins);
            for (const [index, spawn] of schedule.entries()) {
                expect(spawn.cell).toBeGreaterThanOrEqual(0); expect(spawn.cell).toBeLessThan(CELLS);
                expect(spawn.at + visibleMs(spawn.kind)).toBeLessThanOrEqual(ROUND_MS);
                const overlap = schedule.slice(index + 1).find((other) => other.cell === spawn.cell && other.at < spawn.at + visibleMs(spawn.kind));
                expect(overlap).toBeUndefined();
            }
        }
    });

    it('keeps normal penguins up for 0.75 seconds, golden penguins for 0.5 seconds and portraits for one second', () => {
        expect(PENGUIN_VISIBLE_MS).toBe(750);
        expect(GOLDEN_VISIBLE_MS).toBe(500);
        expect(PORTRAIT_VISIBLE_MS).toBe(1_000);
        expect(visibleMs('penguin')).toBe(750);
        expect(visibleMs('golden')).toBe(500);
        expect(visibleMs('portrait')).toBe(1_000);
        for (const kind of ['penguin', 'golden', 'portrait'] as const) {
            const spawns = [{ at: 100, cell: 0, kind, target: -1 }];
            expect(spawnAt(spawns, 0, 100 + visibleMs(kind) - 1)).toBe(0);
            expect(spawnAt(spawns, 0, 100 + visibleMs(kind) + HIT_GRACE_MS - 1)).toBe(0);
            expect(spawnAt(spawns, 0, 100 + visibleMs(kind) + HIT_GRACE_MS)).toBe(-1);
        }
    });

    it('deterministically makes roughly two percent of penguins golden', () => {
        let golden = 0, penguins = 0;
        for (let seed = 0; seed < 300; seed++) {
            const schedule = whackSchedule(`golden-${seed}`, 6);
            for (const spawn of schedule) {
                if (spawn.kind !== 'portrait') penguins++;
                if (spawn.kind === 'golden') golden++;
            }
        }
        expect(golden / penguins).toBeGreaterThan(.018);
        expect(golden / penguins).toBeLessThan(.022);
    });

    it('awards three points for a golden penguin only to the first player', () => {
        const seed = Array.from({ length: 100 }, (_, i) => `golden-${i}`)
            .find((candidate) => whackSchedule(candidate, 2).some((spawn) => spawn.kind === 'golden'))!;
        const round = withSeed(penguinWhack.createRound(['one', 'two']), seed);
        const spawn = whackSchedule(seed, 2).find((item) => item.kind === 'golden')!;
        vi.setSystemTime(data(round).startsAt + spawn.at + 200);
        let next = penguinWhack.play(round, 'one', { cell: spawn.cell, at: Date.now() })!.round;
        next = penguinWhack.play(next, 'two', { cell: spawn.cell, at: Date.now() })!.round;
        expect(data(next).scores).toEqual({ one: 3, two: 0 });
        expect(data(next).penguins['one']).toBe(1);
        expect(data(next).swings.map((swing) => swing.r)).toEqual(['golden', 'taken']);
    });

    it('shows a brief sparkle only when an unclaimed golden penguin emerges', () => {
        const seed = Array.from({ length: 100 }, (_, i) => `sparkle-${i}`).find((candidate) => {
            const spawns = whackSchedule(candidate, 2);
            const goldens = spawns.filter((spawn) => spawn.kind === 'golden');
            return goldens.length === 1 && spawns.some((spawn) => spawn.kind === 'penguin' && Math.abs(spawn.at - goldens[0]!.at) > 500);
        })!;
        const round = withSeed(penguinWhack.createRound(['one', 'two']), seed);
        const spawns = whackSchedule(seed, 2);
        const golden = spawns.find((spawn) => spawn.kind === 'golden')!;
        const normal = spawns.find((spawn) => spawn.kind === 'penguin' && Math.abs(spawn.at - golden.at) > 500)!;
        const render = (current: Round) => renderToStaticMarkup(createElement(penguinWhack.PlayerView, { round: current, playerId: 'one', send: vi.fn() }));

        vi.setSystemTime(data(round).startsAt + normal.at + 100);
        expect(render(round)).not.toContain('whack-golden-sparkle');
        vi.setSystemTime(data(round).startsAt + golden.at + 100);
        expect(render(round)).toContain('whack-golden-sparkle');
        const claimed = penguinWhack.play(round, 'one', { cell: golden.cell, at: Date.now() })!.round;
        expect(render(claimed)).not.toContain('whack-golden-sparkle');
        vi.setSystemTime(data(round).startsAt + golden.at + 450);
        expect(render(round)).not.toContain('whack-golden-sparkle');
    });

    it('awards +1 for a penguin and -1 for a portrait to the first valid swing only', () => {
        expect(() => penguinWhack.createRound(['one'])).toThrow('2 to 12');
        const round = withSeed(penguinWhack.createRound(['one', 'two', 'three']), 'scoring');
        const { startsAt } = data(round);
        const spawns = whackSchedule('scoring', 3);
        const penguin = spawns.find((spawn) => spawn.kind === 'penguin' && spawn.at > 1_000)!;
        const portrait = spawns.find((spawn) => spawn.kind === 'portrait' && spawn.at > penguin.at + 2_000)!;

        expect(penguinWhack.play(round, 'one', { cell: penguin.cell, at: startsAt - 10 })).toBeNull();
        vi.setSystemTime(startsAt + penguin.at + 200);
        for (const action of [null, {}, { cell: 36, at: Date.now() }, { cell: 1.5, at: Date.now() }, { cell: 0, at: 'now' }]) {
            expect(penguinWhack.play(round, 'one', action)).toBeNull();
        }
        expect(penguinWhack.play(round, 'outsider', { cell: penguin.cell, at: Date.now() })).toBeNull();

        // A swing time-stamped before the host received it still counts (latency compensation).
        vi.advanceTimersByTime(250);
        let next = penguinWhack.play(round, 'two', { cell: penguin.cell, at: Date.now() - 250 })!.round;
        next = penguinWhack.play(next, 'one', { cell: penguin.cell, at: Date.now() })!.round;
        expect(data(next).scores).toEqual({ one: 0, two: 1, three: 0 });
        expect(data(next).swings.map((swing) => [swing.p, swing.r])).toEqual([['two', 'penguin'], ['one', 'taken']]);
        expect(penguinWhack.play(next, 'one', { cell: penguin.cell, at: Date.now() + 50 })).toBeNull();

        vi.setSystemTime(startsAt + portrait.at + 100);
        next = penguinWhack.play(next, 'three', { cell: portrait.cell, at: Date.now() - LATENCY_ALLOWANCE_MS * 3 })!.round;
        expect(data(next).swings.at(-1)!.at).toBe(Date.now() - LATENCY_ALLOWANCE_MS);
        next = penguinWhack.play(next, 'three', { cell: portrait.cell, at: Date.now() + SWING_COOLDOWN_MS })!.round;
        expect(data(next).scores['three']).toBe(-1);
        expect(data(next).portraits['three']).toBe(1);
        expect(Object.keys(data(next).claims)).not.toContain(String(spawns.indexOf(penguin)));
    });

    it('ranks by score when the clock runs out', () => {
        const initial = penguinWhack.createRound(['one', 'two', 'three']);
        const round = { ...initial, data: { ...data(initial), scores: { one: 3, two: -1, three: 3 } } };
        expect(penguinWhack.tick!(round, data(round).endsAt - 1)).toBeNull();
        const result = penguinWhack.tick!(round, data(round).endsAt)!;
        expect(data(result.round).finished).toBe(true);
        expect([...data(result.round).winners].sort()).toEqual(['one', 'three']);
        expect(result.placements).toEqual([expect.arrayContaining([['one'], ['three']]), [['two']]]);
    });

    it('lets computer players compete in local preview, without all of them scoring every penguin', () => {
        let preview = startPreview('penguin-whack');
        const start = data(preview.round!).startsAt;
        while (!data(preview.round!).finished) {
            vi.advanceTimersByTime(50);
            preview = tickPreview(preview, Date.now());
        }
        const final = data(preview.round!);
        expect(Date.now()).toBeGreaterThanOrEqual(start + ROUND_MS);
        expect(final.scores[PREVIEW_PLAYER_ID]).toBe(0);
        const bots = final.order.filter((id) => id !== PREVIEW_PLAYER_ID);
        expect(bots.every((id) => final.penguins[id]! > 0)).toBe(true);
        const hit = bots.reduce((sum, id) => sum + final.penguins[id]!, 0);
        const total = whackSchedule(final.seed, final.order.length).filter((spawn) => spawn.kind !== 'portrait').length;
        expect(hit).toBeLessThan(total);
        expect(bots.some((id) => final.portraits[id]! > 0)).toBe(true);
    });
});
