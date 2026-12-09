import { describe, expect, it } from 'vitest';
import { presentPop } from './presentPop';

interface PopTestState { safe: string[]; current: number; turn: number; pop: number; available: number[]; deadline: number; finished: boolean }

describe('Present Pop', () => {
    it('validates player counts and hides the pop box from every viewer', () => {
        expect(() => presentPop.createRound(['one'])).toThrow('2 to 12');
        expect(() => presentPop.createRound(['one', 'one'])).toThrow('2 to 12');
        const round = presentPop.createRound(Array.from({ length: 12 }, (_, i) => `${i}`));
        expect((presentPop.playerRound!(round, 'spectator').data as PopTestState).pop).toBe(-1);
        expect((round.data as PopTestState).pop).toBeGreaterThanOrEqual(0);
    });

    it('rejects invalid turns and awards the last remaining player once', () => {
        let round = presentPop.createRound(['one', 'two', 'three']);
        let data = round.data as PopTestState;
        expect(presentPop.play(round, data.safe[(data.current + 1) % data.safe.length]!, { turn: data.turn, box: data.pop })).toBeNull();
        expect(presentPop.play(round, data.safe[data.current]!, { turn: data.turn + 1, box: data.pop })).toBeNull();
        const first = presentPop.play(round, data.safe[data.current]!, { turn: data.turn, box: data.pop })!;
        expect(first.awards).toBeUndefined();
        round = first.round;
        data = round.data as PopTestState;
        const result = presentPop.play(round, data.safe[data.current]!, { turn: data.turn, box: data.pop })!;
        const final = result.round.data as PopTestState;
        expect(final.finished).toBe(true);
        expect(result.awards).toEqual({ [final.safe[0]!]: 5 });
        expect(presentPop.tick!(result.round, data.deadline + 100_000)).toBeNull();
    });

    it('opens a box on timeout and moves the deadline forward', () => {
        const round = presentPop.createRound(['one', 'two']);
        const data = round.data as PopTestState;
        expect(presentPop.tick!(round, data.deadline - 1)).toBeNull();
        const result = presentPop.tick!(round, data.deadline)!;
        const next = result.round.data as PopTestState;
        expect(next.turn).toBe(1);
        expect(next.deadline).toBeGreaterThan(data.deadline);
    });
});
