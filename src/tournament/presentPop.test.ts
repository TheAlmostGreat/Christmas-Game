import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { presentPop, presentPosition, type PopState } from './presentPop';
import type { Round } from './types';

const state = (round: Round): PopState => round.data as PopState;

function walkTo(round: Round, id: string, box: number): Round {
    const target = presentPosition(state(round).available.indexOf(box));
    for (let moves = 0; moves < 10; moves++) {
        const data = state(round), point = data.positions[id]!;
        const distance = Math.hypot(target.x - point.x, target.z - point.z);
        if (distance <= 1.8) return round;
        const step = Math.min(1.4, distance) / distance;
        const result = presentPop.play(round, id, { type: 'move', turn: data.turn, x: point.x + (target.x - point.x) * step, z: point.z + (target.z - point.z) * step });
        expect(result).not.toBeNull();
        round = result!.round;
    }
    throw new Error('Could not reach present.');
}

function grab(round: Round, id: string, box: number): Round {
    round = walkTo(round, id, box);
    const result = presentPop.play(round, id, { turn: state(round).turn, box });
    expect(result).not.toBeNull();
    return result!.round;
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(10_000); });
afterEach(() => { vi.useRealTimers(); });

describe('Present Pop', () => {
    it('renders a first-person shared arena, countdown, and piled presents', () => {
        const round = presentPop.createRound(['one', 'two', 'three', 'four']);
        const players = state(round).order.map((id) => ({ id, name: id, score: 0, avatarId: null, connected: true }));
        const markup = renderToStaticMarkup(createElement(presentPop.PlayerView, { round, playerId: 'one', players, send: () => undefined, hostClockOffset: 2_000 }));
        expect(markup).toContain('Present Pop arena: first-person view');
        expect(markup).toContain('12 seconds to grab');
        expect(markup).toContain('WASD');
        expect(markup).toContain('Walking controls');
        expect(markup).toMatch(/<div class="party-arena"[^>]*role="application"[^>]*><\/div>/);
        for (const id of state(round).order) expect(markup).toContain(id);
        expect(state(round).available.map(presentPosition).some((point) => point.y > 0)).toBe(true);
        expect(state(round).available.every((box) => Math.hypot(presentPosition(box).x, presentPosition(box).z) <= 1)).toBe(true);
    });

    it('validates player counts and has no dangerous gifts to leak before selection closes', () => {
        for (const ids of [[], ['one'], ['one', 'one'], Array.from({ length: 13 }, (_, i) => `${i}`)]) {
            expect(() => presentPop.createRound(ids)).toThrow('2 to 12');
        }
        const round = presentPop.createRound(Array.from({ length: 12 }, (_, i) => `${i}`));
        expect(state(round).bursts).toEqual([]);
        expect(state(round).available).toHaveLength(12);
        expect(state(round).deadline - Date.now()).toBe(10_000);
        expect(presentPop.addPlayer(round, 'late')).toBe(round);
        const markup = renderToStaticMarkup(createElement(presentPop.PlayerView, { round, playerId: 'late', send: () => undefined }));
        expect(markup).toContain('play in the next game');
    });

    it('lets everyone grab in any order, reserves gifts, and explodes only after the final grab', () => {
        let round = presentPop.createRound(['one', 'two', 'three']);
        const order = [...state(round).order].reverse();
        round = grab(round, order[0]!, 0);
        expect(state(round)).toMatchObject({ phase: 'grabbing', bursts: [] });
        expect(state(round).safe).toEqual(expect.arrayContaining(order));
        expect(state(round).available).not.toContain(0);
        expect(presentPop.play(round, order[0]!, { turn: 0, box: 1 })).toBeNull();
        round = walkTo(round, order[1]!, 0);
        expect(presentPop.play(round, order[1]!, { turn: 0, box: 0 })).toBeNull();
        round = grab(round, order[1]!, 1);
        expect(state(round).phase).toBe('grabbing');
        round = grab(round, order[2]!, 2);
        const data = state(round);
        expect(data.phase).toBe('exploding');
        expect(data.deadline).toBe(Date.now() + 3_000);
        expect(data.safe).toHaveLength(2);
        expect(data.bursts).toHaveLength(1);
        expect(data.bursts[0]!.box).toBe(data.picks[data.bursts[0]!.player]);
        expect(data.bursts[0]!.phrase).toMatch(/Christmas|Sleigh|BOOM/);
        expect(presentPop.play(round, data.safe[0]!, { type: 'move', turn: 0, x: 0, z: 0 })).toBeNull();
    });

    it('rejects stale, out-of-range, nonfinite, spectator, and late actions without changing state', () => {
        const round = presentPop.createRound(['one', 'two']), original = structuredClone(round);
        for (const action of [null, {}, { turn: 1, box: 0 }, { turn: 0, box: 0 }, { turn: 0, box: -1 }, { turn: 0, box: .5 },
            { type: 'move', turn: 0, x: NaN, z: 0 }, { type: 'move', turn: 0, x: Infinity, z: 0 },
            { type: 'move', turn: 0, x: 6, z: 0 }, { type: 'move', turn: 0, x: 0, z: 0 }]) {
            expect(presentPop.play(round, 'one', action)).toBeNull();
        }
        expect(presentPop.play(round, 'spectator', { turn: 0, box: 0 })).toBeNull();
        const nearby = walkTo(round, 'one', 0);
        vi.setSystemTime(state(round).deadline);
        expect(presentPop.play(nearby, 'one', { turn: 0, box: 0 })).toBeNull();
        expect(round).toEqual(original);
    });

    it('assigns unique unclaimed presents at exactly ten seconds and resets only survivors after the blast', () => {
        let round = presentPop.createRound(['one', 'two', 'three', 'four']);
        round = grab(round, 'one', 0);
        const original = structuredClone(round), deadline = state(round).deadline;
        expect(presentPop.tick!(round, deadline - 1)).toBeNull();
        round = presentPop.tick!(round, deadline)!.round;
        const data = state(round);
        expect(data.picks['one']).toBe(0);
        expect(new Set(Object.values(data.picks)).size).toBe(4);
        expect(data.safe).toHaveLength(3);
        const victim = data.bursts[0]!.player, victimPosition = data.positions[victim];
        expect(presentPop.tick!(round, data.deadline - 1)).toBeNull();
        round = presentPop.tick!(round, data.deadline)!.round;
        expect(state(round)).toMatchObject({ phase: 'grabbing', turn: 1, picks: {}, bursts: [], deadline: data.deadline + 10_000 });
        expect(state(round).available).toHaveLength(3);
        expect(state(round).positions[victim]).toEqual(victimPosition);
        for (const id of state(round).safe) expect(Math.hypot(state(round).positions[id]!.x, state(round).positions[id]!.z)).toBeCloseTo(4);
        expect(presentPop.play(round, victim, { turn: 1, box: 0 })).toBeNull();
        expect(presentPop.play(round, state(round).safe[0]!, { turn: 0, box: 0 })).toBeNull();
        expect(original).toMatchObject({ data: { phase: 'grabbing' } });
        expect(state(original).safe).toEqual(expect.arrayContaining(['one', 'two', 'three', 'four']));
    });

    it('finishes every supported lobby size, ties simultaneous knockouts, and awards the winner once after the final blast', () => {
        for (let count = 2; count <= 12; count++) {
            let round = presentPop.createRound(Array.from({ length: count }, (_, i) => `player-${i}`));
            const eliminatedGroups: string[][] = [];
            let awards: Record<string, number> | undefined;
            for (let turn = 0; turn < 12 && state(round).phase !== 'finished'; turn++) {
                const explosion = presentPop.tick!(round, state(round).deadline)!;
                expect(explosion.awards).toBeUndefined();
                round = explosion.round;
                const data = state(round);
                expect(data.phase).toBe('exploding');
                expect(data.safe.length).toBeGreaterThan(0);
                eliminatedGroups.unshift(data.bursts.map((burst) => burst.player));
                const result = presentPop.tick!(round, data.deadline)!;
                round = result.round;
                if (state(round).phase === 'finished') {
                    awards = result.awards;
                    expect(result.placements).toEqual([[[data.safe[0]!]], ...eliminatedGroups.map((ids) => data.order.filter((id) => ids.includes(id)).map((id) => [id]))]);
                } else expect(result.awards).toBeUndefined();
            }
            expect(state(round).phase).toBe('finished');
            expect(awards).toEqual({ [state(round).safe[0]!]: 5 });
            expect(presentPop.tick!(round, state(round).deadline + 100_000)).toBeNull();
            expect(presentPop.play(round, state(round).safe[0]!, { turn: state(round).turn, box: 0 })).toBeNull();
        }
    });

    it('runs simultaneous preview bots through a complete game without timeouts', () => {
        let round = presentPop.createRound(['one', 'two', 'three', 'four']);
        for (let step = 0; step < 100 && state(round).phase !== 'finished'; step++) {
            if (state(round).phase === 'exploding') {
                vi.setSystemTime(state(round).deadline);
                round = presentPop.tick!(round, Date.now())!.round;
            } else {
                for (const id of state(round).order) {
                    const action = presentPop.previewBotAction!(round, id);
                    if (action) {
                        const result = presentPop.play(round, id, action);
                        expect(result).not.toBeNull();
                        round = result!.round;
                    }
                }
            }
        }
        expect(state(round).phase).toBe('finished');
        expect(presentPop.previewBotAction!(round, state(round).safe[0]!)).toBeNull();
    });
});
