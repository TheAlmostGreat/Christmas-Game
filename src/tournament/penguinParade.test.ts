import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { penguinParade } from './penguinParade';
import { PREVIEW_PLAYER_ID, startPreview, tickPreview } from './preview';
import type { Round } from './types';

interface Racer { x: number; z: number; hits: number; movedAt: number; safeUntil: number }
interface ParadeTestState {
    order: string[]; racers: Record<string, Racer>; startsAt: number; simulatedAt: number;
    deadline: number; finished: boolean; winners: string[];
}
const state = (round: Round): ParadeTestState => round.data as ParadeTestState;
const racer = (x: number, z: number): Racer => ({ x, z, hits: 0, movedAt: 10_000, safeUntil: 10_000 });
const withRacers = (round: Round, racers: Record<string, Racer>): Round => ({ ...round, data: { ...state(round), racers } });

describe('Penguin Parade continuous crossing', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(10_000); });
    afterEach(() => { vi.useRealTimers(); });

    it('validates players, bounds and host-side movement speed', () => {
        for (const ids of [['one'], ['one', 'one'], Array.from({ length: 13 }, (_, i) => `${i}`)]) {
            expect(() => penguinParade.createRound(ids)).toThrow('2 to 12');
        }
        const initial = penguinParade.createRound(['one', 'two']);
        const round = withRacers(initial, { one: racer(-2, 6), two: racer(2, 6) });
        vi.advanceTimersByTime(300);
        expect(penguinParade.addPlayer(round, 'late')).toBe(round);
        expect(penguinParade.play(round, 'outsider', { move: { x: -2, z: 5 } })).toBeNull();
        for (const move of [{ x: NaN, z: 0 }, { x: 7, z: 0 }, { x: -2, z: 3 }]) {
            expect(penguinParade.play(round, 'one', { move })).toBeNull();
        }
        const moved = penguinParade.play(round, 'one', { move: { x: -2, z: 5 } })!.round;
        expect(state(moved).racers['one']).toMatchObject({ z: 5, hits: 0 });
        expect(penguinParade.play(moved, 'one', { move: { x: -2, z: 4.9 } })).toBeNull();
    });

    it('detects moving traffic hitting stationary players on a delayed tick', () => {
        const round = withRacers(penguinParade.createRound(['one', 'two']), { one: racer(0, 3.5), two: racer(0, 6) });
        const next = penguinParade.tick!(round, 20_000)!.round;
        expect(state(next).racers['one']).toMatchObject({ z: 4.7, hits: 1 });
        expect(state(next).racers['two']).toMatchObject({ z: 6, hits: 0 });
        expect(state(next).simulatedAt).toBe(20_000);
    });

    it('resolves both traffic directions consistently across delayed and frequent ticks', () => {
        const round = withRacers(penguinParade.createRound(['one', 'two']), { one: racer(0, 3.5), two: racer(0, 1) });
        const delayed = penguinParade.tick!(round, 18_000)!.round;
        let frequent = round;
        for (let time = 10_100; time <= 18_000; time += 100) frequent = penguinParade.tick!(frequent, time)!.round;
        expect(state(delayed).racers).toEqual(state(frequent).racers);
        expect(state(delayed).racers['one']!.hits).toBe(1);
        expect(state(delayed).racers['two']!.hits).toBe(1);
    });

    it('applies traffic that passed before a player action on the host', () => {
        const round = withRacers(penguinParade.createRound(['one', 'two']), { one: racer(0, 3.5), two: racer(0, 6) });
        vi.advanceTimersByTime(2_000);
        const result = penguinParade.play(round, 'one', { move: { x: 0, z: 2.5 } })!;
        expect(state(result.round).racers['one']).toMatchObject({ z: 4.7, hits: 1 });
    });

    it('detects crossing a penguin during a move and allows later bumps', () => {
        const round = withRacers(penguinParade.createRound(['one', 'two']), { one: racer(-2, 4.4), two: racer(2, 6) });
        vi.advanceTimersByTime(300);
        const moved = penguinParade.play(round, 'one', { move: { x: -2, z: 3.4 } })!.round;
        expect(state(moved).racers['one']).toMatchObject({ hits: 1, z: 4.6, safeUntil: 11_300 });
        const inLane = withRacers(moved, { ...state(moved).racers, one: { ...state(moved).racers['one']!, z: 3.5 } });
        expect(state(penguinParade.tick!(inLane, 16_000)!.round).racers['one']!.hits).toBe(2);
    });

    it('finishes and ranks by progress once, including ties at the deadline', () => {
        const initial = penguinParade.createRound(['one', 'two']);
        const round = withRacers(initial, { one: racer(-2, 5), two: racer(2, 5) });
        const result = penguinParade.tick!(round, state(round).deadline + 10_000)!;
        expect(result.awards).toEqual({ one: 2, two: 2 });
        expect(result.placements).toEqual([state(round).order.map((id) => [id])]);
        expect(penguinParade.tick!(result.round, state(round).deadline + 20_000)).toBeNull();
        expect(penguinParade.play(result.round, 'one', { move: { x: -2, z: 4 } })).toBeNull();
    });

    it('awards an immediate finish through play', () => {
        const round = withRacers(penguinParade.createRound(['one', 'two']), { one: racer(-2, -5.5), two: racer(2, 6) });
        vi.advanceTimersByTime(300);
        const result = penguinParade.play(round, 'one', { move: { x: -2, z: -6 } })!;
        expect(result.awards).toEqual({ one: 5 });
        expect(result.placements).toEqual([[['one']], [['two']]]);
        expect(state(result.round).finished).toBe(true);
    });

    it('runs computer racers in local preview and completes', () => {
        let preview = startPreview('penguin-parade');
        for (let i = 0; i < 760 && !state(preview.round!).finished; i++) {
            vi.advanceTimersByTime(100);
            preview = tickPreview(preview, Date.now());
        }
        const data = state(preview.round!);
        expect(data.finished).toBe(true);
        expect(data.winners.some((id) => id !== PREVIEW_PLAYER_ID && data.racers[id]!.z === -6)).toBe(true);
    });
});
