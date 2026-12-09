import { describe, expect, it, vi } from 'vitest';
import { jingleJump } from './jingleJump';

interface JumpTestState { phase: string; turn: number; deadline: number; alive: string[] }

describe('Jingle Jump', () => {
    it('validates jumps and awards the last jumper once', () => {
        vi.useFakeTimers();
        try {
            expect(() => jingleJump.createRound(['one'])).toThrow('2 to 12');
            let round = jingleJump.createRound(['one', 'two', 'three']);
            expect(jingleJump.play(round, 'one', { turn: 0 })).toBeNull();
            const ready = round.data as JumpTestState;
            vi.setSystemTime(ready.deadline);
            round = jingleJump.tick!(round, ready.deadline)!.round;
            expect(jingleJump.play(round, 'one', { turn: 1 })).toBeNull();
            round = jingleJump.play(round, 'one', { turn: 0 })!.round;
            expect(jingleJump.play(round, 'one', { turn: 0 })).toBeNull();
            const deadline = (round.data as JumpTestState).deadline;
            vi.setSystemTime(deadline);
            expect(jingleJump.play(round, 'two', { turn: 0 })).toBeNull();
            const result = jingleJump.tick!(round, deadline)!;
            expect(result.awards).toEqual({ one: 5 });
            expect(jingleJump.tick!(result.round, deadline + 100_000)).toBeNull();
        } finally { vi.useRealTimers(); }
    });

    it('ties the remaining players if everyone misses the final swing', () => {
        let round = jingleJump.createRound(['one', 'two']);
        const ready = round.data as JumpTestState;
        round = jingleJump.tick!(round, ready.deadline)!.round;
        const result = jingleJump.tick!(round, (round.data as JumpTestState).deadline)!;
        expect(result.awards).toEqual({ one: 2, two: 2 });
    });
});
