import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { penguinParade } from './penguinParade';
import { playPreview, PREVIEW_PLAYER_ID, startPreview, tickPreview } from './preview';

interface Racer { x: number; z: number; distance: number; hits: number; movedAt: number; jumpAt: number | null }
interface ParadeTestState {
    order: string[]; racers: Record<string, Racer>; penguins: number[];
    turn: number; deadline: number; finished: boolean;
}

describe('Penguin Parade arena', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(10_000); });
    afterEach(() => { vi.useRealTimers(); });

    it('validates players, movement, speed, and collisions', () => {
        for (const ids of [['one'], ['one', 'one'], Array.from({ length: 13 }, (_, i) => `${i}`)]) {
            expect(() => penguinParade.createRound(ids)).toThrow('2 to 12');
        }
        const initial = penguinParade.createRound(['one', 'two']);
        const data = initial.data as ParadeTestState;
        const round = { ...initial, data: { ...data, racers: {
            one: { x: -2, z: 6, distance: 0, hits: 0, movedAt: 10_000, jumpAt: null },
            two: { x: 0, z: 6, distance: 0, hits: 0, movedAt: 10_000, jumpAt: null }
        } } };
        vi.advanceTimersByTime(300);
        expect(penguinParade.addPlayer(round, 'late')).toBe(round);
        expect(penguinParade.play(round, 'outsider', { turn: 0, move: { x: -2, z: 5 } })).toBeNull();
        expect(penguinParade.play(round, 'one', { turn: 1, move: { x: -2, z: 5 } })).toBeNull();
        for (const move of [{ x: NaN, z: 0 }, { x: 7, z: 0 }, { x: -2, z: 3 }, { x: -.85, z: 6 }]) {
            expect(penguinParade.play(round, 'one', { turn: 0, move })).toBeNull();
        }
        const moved = penguinParade.play(round, 'one', { turn: 0, move: { x: -2, z: 5 } })!.round;
        expect((moved.data as ParadeTestState).racers['one']).toMatchObject({ z: 5, distance: 1, hits: 0 });
        expect(penguinParade.play(moved, 'one', { turn: 0, move: { x: -2, z: 4.9 } })).toBeNull();
    });

    it('uses crossing time to resolve jumps and bumps even on delayed ticks', () => {
        const initial = penguinParade.createRound(['one', 'two']);
        const data = initial.data as ParadeTestState;
        const round = { ...initial, data: { ...data, penguins: [-2, 2], racers: {
            one: { x: -2, z: 0, distance: 6, hits: 0, movedAt: 10_000, jumpAt: null },
            two: { x: 2, z: 0, distance: 6, hits: 0, movedAt: 10_000, jumpAt: null }
        } } };
        vi.setSystemTime(11_600);
        const jumping = penguinParade.play(round, 'one', { turn: 0, jump: true })!.round;
        expect(penguinParade.play(jumping, 'one', { turn: 0, jump: true })).toBeNull();
        const result = penguinParade.tick!(jumping, data.deadline)!;
        const next = result.round.data as ParadeTestState;
        expect(next.racers['one']).toMatchObject({ z: 0, distance: 6, hits: 0, jumpAt: null });
        expect(next.racers['two']).toMatchObject({ z: 1.2, distance: 4.8, hits: 1 });
        expect(next.turn).toBe(1);
    });

    it('awards simultaneous finishers once', () => {
        const initial = penguinParade.createRound(['one', 'two']);
        const data = initial.data as ParadeTestState;
        const round = { ...initial, data: { ...data, penguins: [], racers: {
            one: { x: -2, z: -6, distance: 12, hits: 0, movedAt: 10_000, jumpAt: null },
            two: { x: 2, z: -6, distance: 12, hits: 0, movedAt: 10_000, jumpAt: null }
        } } };
        const result = penguinParade.tick!(round, data.deadline - 1)!;
        expect(result.awards).toEqual({ one: 2, two: 2 });
        expect(result.placements).toEqual([data.order.map((id) => [id])]);
        expect(penguinParade.tick!(result.round, data.deadline + 100_000)).toBeNull();
    });

    it('completes local preview with computer racers', () => {
        let preview = startPreview('penguin-parade');
        for (let i = 0; i < 1_200; i++) {
            vi.advanceTimersByTime(100);
            preview = tickPreview(preview, Date.now());
            const data = preview.round!.data as ParadeTestState;
            if (data.finished) break;
            const me = data.racers[PREVIEW_PLAYER_ID]!;
            if (me.jumpAt === null) preview = playPreview(preview, { turn: data.turn, jump: true });
        }
        expect((preview.round!.data as ParadeTestState).finished).toBe(true);
    });
});
