import { describe, expect, it } from 'vitest';
import { penguinParade } from './penguinParade';
import { playPreview, PREVIEW_PLAYER_ID, startPreview, tickPreview } from './preview';

interface Racer { lane: 0 | 1 | 2; distance: number; hits: number }
interface ParadeTestState { order: string[]; racers: Record<string, Racer>; penguins: (0 | 1 | 2)[]; turn: number; deadline: number; finished: boolean }

describe('Penguin Parade', () => {
    it('validates moves and resolves dodges, bumps, and missing choices', () => {
        expect(() => penguinParade.createRound(['one'])).toThrow('2 to 12');
        expect(() => penguinParade.createRound(['one', 'one'])).toThrow('2 to 12');
        const initial = penguinParade.createRound(['one', 'two', 'three']);
        const data = initial.data as ParadeTestState;
        const round = { ...initial, data: { ...data, racers: {
            one: { lane: 1, distance: 0, hits: 0 }, two: { lane: 1, distance: 0, hits: 0 }, three: { lane: 1, distance: 0, hits: 0 }
        }, penguins: [0] } };
        expect(penguinParade.play(round, 'spectator', { turn: 0, lane: 1 })).toBeNull();
        expect(penguinParade.play(round, 'one', { turn: 1, lane: 1 })).toBeNull();
        let next = penguinParade.play(round, 'one', { turn: 0, lane: 1 })!.round;
        expect(penguinParade.play(next, 'one', { turn: 0, lane: 1 })).toBeNull();
        next = penguinParade.play(next, 'two', { turn: 0, lane: 0 })!.round;
        const result = penguinParade.tick!(next, data.deadline)!;
        const racers = (result.round.data as ParadeTestState).racers;
        expect(racers['one']).toEqual({ lane: 1, distance: 1, hits: 0 });
        expect(racers['two']).toEqual({ lane: 0, distance: 0, hits: 1 });
        expect(racers['three']!.distance).toBe(0);
    });

    it('awards simultaneous finishers once', () => {
        const initial = penguinParade.createRound(['one', 'two']);
        const data = initial.data as ParadeTestState;
        const round = { ...initial, data: { ...data, racers: {
            one: { lane: 1, distance: 11, hits: 0 }, two: { lane: 1, distance: 11, hits: 0 }
        }, penguins: [0], moves: { one: 1, two: 1 } } };
        const result = penguinParade.tick!(round, data.deadline - 1)!;
        expect(result.awards).toEqual({ one: 2, two: 2 });
        expect(penguinParade.tick!(result.round, data.deadline + 100_000)).toBeNull();
    });

    it('prevents moving across two lanes in one wave', () => {
        const round = penguinParade.createRound(['one', 'two']);
        const data = round.data as ParadeTestState;
        const player = data.order.find((id) => data.racers[id]!.lane === 0)!;
        expect(penguinParade.play(round, player, { turn: 0, lane: 2 })).toBeNull();
    });

    it('completes local preview with computer racers', () => {
        let preview = startPreview('penguin-parade');
        for (let i = 0; i < 24; i++) {
            const data = preview.round!.data as ParadeTestState;
            if (data.finished) break;
            const me = data.racers[PREVIEW_PLAYER_ID]!;
            const reachable = ([0, 1, 2] as const).filter((lane) => Math.abs(lane - me.lane) <= 1);
            const lane = reachable.find((item) => !data.penguins.includes(item)) ?? me.lane;
            preview = playPreview(preview, { turn: data.turn, lane });
            preview = tickPreview(preview, Date.now());
        }
        expect((preview.round!.data as ParadeTestState).finished).toBe(true);
    });
});
