import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { presentPop } from './presentPop';
import type { Round } from './types';

interface PopTestState { safe: string[]; current: number; turn: number; pop: number; available: number[]; deadline: number; finished: boolean; positions: Record<string, { x: number; z: number }> }

function walkTo(round: Round, id: string, box: number): Round {
    const target = { x: (box - 2) * 2, z: 0 };
    let data = round.data as PopTestState;
    while (Math.hypot(data.positions[id]!.x - target.x, data.positions[id]!.z) > 1.2) {
        const point = data.positions[id]!, distance = Math.hypot(target.x - point.x, target.z - point.z);
        const step = Math.min(1.4, distance) / distance;
        round = presentPop.play(round, id, { type: 'move', turn: data.turn, x: point.x + (target.x - point.x) * step, z: point.z + (target.z - point.z) * step })!.round;
        data = round.data as PopTestState;
    }
    return round;
}

describe('Present Pop', () => {
    it('renders an arena rather than gift buttons', () => {
        const round = presentPop.createRound(['one', 'two']);
        const markup = renderToStaticMarkup(createElement(presentPop.PlayerView, { round, playerId: 'one', send: () => undefined }));
        expect(markup).toContain('Present Pop arena');
        expect(markup).toMatch(/<div class="party-arena"[^>]*role="application"[^>]*><\/div>/);
    });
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
        expect(presentPop.play(round, data.safe[data.current]!, { turn: data.turn, box: data.pop })).toBeNull();
        expect(presentPop.play(round, data.safe[data.current]!, { type: 'move', turn: data.turn, x: NaN, z: 0 })).toBeNull();
        round = walkTo(round, data.safe[data.current]!, data.pop);
        data = round.data as PopTestState;
        const firstOut = data.safe[data.current]!;
        const first = presentPop.play(round, data.safe[data.current]!, { turn: data.turn, box: data.pop })!;
        expect(first.awards).toBeUndefined();
        round = first.round;
        data = round.data as PopTestState;
        round = walkTo(round, data.safe[data.current]!, data.pop);
        data = round.data as PopTestState;
        const result = presentPop.play(round, data.safe[data.current]!, { turn: data.turn, box: data.pop })!;
        const final = result.round.data as PopTestState;
        expect(final.finished).toBe(true);
        expect(result.awards).toEqual({ [final.safe[0]!]: 5 });
        expect(result.placements).toEqual([[[final.safe[0]!]], [[data.safe[data.current]!]], [[firstOut]]]);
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
