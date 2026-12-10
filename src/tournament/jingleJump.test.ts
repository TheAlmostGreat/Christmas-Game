import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { jingleJump } from './jingleJump';
import { playPreview, PREVIEW_PLAYER_ID, startPreview, tickPreview } from './preview';

interface JumpTestState {
    phase: string; turn: number; deadline: number; alive: string[]; order: string[];
    positions: Record<string, { x: number; z: number }>; movedAt: Record<string, number>; jumped: string[];
}

describe('Jingle Jump arena', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(10_000); });
    afterEach(() => { vi.useRealTimers(); });

    it('validates seats, bounds, speed, rivals and host phase', () => {
        for (const ids of [['one'], ['one', 'one'], Array.from({ length: 13 }, (_, i) => `${i}`)]) {
            expect(() => jingleJump.createRound(ids)).toThrow('2 to 12');
        }
        const round = jingleJump.createRound(['one', 'two']);
        const data = round.data as JumpTestState, from = data.positions['one']!;
        expect(jingleJump.addPlayer(round, 'late')).toBe(round);
        expect(jingleJump.play(round, 'one', { turn: 0, jump: true })).toBeNull();
        expect(jingleJump.play(round, 'outsider', { turn: 0, move: from })).toBeNull();
        expect(jingleJump.play(round, 'one', { turn: 1, move: from })).toBeNull();
        for (const move of [{ x: NaN, z: 0 }, { x: 7, z: 0 }, { x: from.x + 3, z: from.z }, data.positions['two']!]) {
            expect(jingleJump.play(round, 'one', { turn: 0, move })).toBeNull();
        }
        const moved = jingleJump.play(round, 'one', { turn: 0, move: { x: from.x, z: from.z + 1 } })!.round;
        expect((moved.data as JumpTestState).positions['one']!.z).toBe(from.z + 1);
        expect(jingleJump.play(moved, 'one', { turn: 0, move: { x: from.x, z: from.z + 1.1 } })).toBeNull();
    });

    it('uses position-dependent crossing times even with a delayed tick and awards once', () => {
        let round = jingleJump.createRound(['one', 'two', 'three']);
        const ready = round.data as JumpTestState;
        vi.setSystemTime(ready.deadline);
        round = jingleJump.tick!(round, ready.deadline)!.round;
        round = { ...round, data: { ...(round.data as JumpTestState), positions: { one: { x: -3, z: 0 }, two: { x: 0, z: 3 }, three: { x: 3, z: -3 } } } };
        const deadline = (round.data as JumpTestState).deadline;
        vi.setSystemTime(deadline - 1_800);
        round = jingleJump.play(round, 'one', { turn: 0, jump: true })!.round;
        round = jingleJump.play(round, 'two', { turn: 0, jump: true })!.round;
        expect(jingleJump.play(round, 'one', { turn: 0, jump: true })).toBeNull();
        vi.setSystemTime(deadline);
        expect(jingleJump.play(round, 'three', { turn: 0, jump: true })).toBeNull();
        const result = jingleJump.tick!(round, deadline + 1_000)!;
        expect((result.round.data as JumpTestState).alive).toEqual(['one']);
        expect(result.awards).toEqual({ one: 5 });
        expect(result.placements).toEqual([[['one']], [['two'], ['three']]]);
        expect(jingleJump.tick!(result.round, deadline + 100_000)).toBeNull();
        expect(jingleJump.play(result.round, 'one', { turn: 1, jump: true })).toBeNull();
    });

    it('does not let a late jump retroactively avoid a crossing', () => {
        let round = jingleJump.createRound(['one', 'two']);
        const ready = round.data as JumpTestState;
        vi.setSystemTime(ready.deadline);
        round = jingleJump.tick!(round, ready.deadline)!.round;
        vi.setSystemTime((round.data as JumpTestState).deadline - 100);
        round = jingleJump.play(round, 'one', { turn: 0, jump: true })!.round;
        const result = jingleJump.tick!(round, (round.data as JumpTestState).deadline)!;
        expect(result.awards).toEqual({ one: 2, two: 2 });
    });

    it('runs a full local 3D preview with timed computer jumps', () => {
        let preview = startPreview('jingle-jump');
        for (let i = 0; i < 600; i++) {
            vi.advanceTimersByTime(100);
            preview = tickPreview(preview, Date.now());
            const data = preview.round!.data as JumpTestState;
            if (data.phase === 'finished') break;
            const crossing = data.deadline - 3_000 + (data.positions[PREVIEW_PLAYER_ID]!.z + 7) / 14 * 3_000;
            if (data.phase === 'jump' && !data.jumped.includes(PREVIEW_PLAYER_ID) && crossing - Date.now() >= 150 && crossing - Date.now() <= 650) {
                preview = playPreview(preview, { turn: data.turn, jump: true });
            }
        }
        expect((preview.round!.data as JumpTestState).phase).toBe('finished');
        expect(preview.score).toBe(6);
    });
});
