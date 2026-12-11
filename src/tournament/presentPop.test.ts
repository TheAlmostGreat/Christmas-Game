import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { presentPop, presentPosition, type PopState } from './presentPop';
import { PresentPopStick } from './presentPopControls';
import type { Round } from './types';

const state = (round: Round): PopState => round.data as PopState;

function focus(round: Round, id: string, box: number): Round {
    const result = presentPop.play(round, id, { type: 'focus', turn: state(round).turn, box });
    expect(result).not.toBeNull();
    return result!.round;
}

function grab(round: Round, id: string, box: number): Round {
    round = focus(round, id, box);
    const result = presentPop.play(round, id, { type: 'grab', turn: state(round).turn, box });
    expect(result).not.toBeNull();
    return result!.round;
}

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(10_000); });
afterEach(() => { vi.useRealTimers(); });

describe('Present Pop', () => {
    it('renders one top-down 3D arena with separate browse and confirm controls', () => {
        const round = presentPop.createRound(['one', 'two', 'three', 'four']);
        const players = state(round).order.map((id) => ({ id, name: id, score: 0, avatarId: null, connected: true }));
        const markup = renderToStaticMarkup(createElement(presentPop.PlayerView, { round, playerId: 'one', players, send: () => undefined, hostClockOffset: 2_000 }));
        expect(markup).toContain('Present Pop arena: top-down 3D view');
        expect(markup).toContain('12 seconds to grab');
        expect(markup).toContain('Present selection joystick');
        expect(markup).toContain('Grab selected present');
        expect(markup).toContain('Previous present');
        expect(markup).toContain('Next present');
        expect(markup).not.toContain('Walking controls');
        expect(markup).not.toContain('first-person');
        expect(markup).toMatch(/<div class="party-arena"[^>]*role="application"[^>]*><\/div>/);
        for (const id of state(round).order) expect(markup).toContain(id);
        const grid = Array.from({ length: 12 }, (_, box) => presentPosition(box, 12));
        expect(new Set(grid.map((point) => point.x)).size).toBe(4);
        expect(new Set(grid.map((point) => point.z)).size).toBe(3);
    });

    it('moves the entire character to adjacent free gifts without confirming or moving anyone else', () => {
        let round = presentPop.createRound(['one', 'two', 'three', 'four']);
        round = focus(round, 'one', 0);
        round = grab(round, 'two', 1);
        const before = structuredClone(state(round));
        round = presentPop.play(round, 'one', { type: 'step', turn: 0, direction: 1 })!.round;
        const point = presentPosition(2, 4);
        expect(state(round).positions['one']).toEqual({ x: point.x - .9, z: point.z + .3 });
        expect(state(round).cursors['one']).toBe(2);
        expect(state(round).picks).toEqual(before.picks);
        expect(state(round).positions['three']).toEqual(before.positions['three']);
        expect(presentPop.play(round, 'one', { type: 'grab', turn: 0, box: 3 })).toBeNull();
        round = presentPop.play(round, 'one', { type: 'step', turn: 0, direction: -1 })!.round;
        expect(state(round).cursors['one']).toBe(0);
        expect(presentPop.play(round, 'one', { type: 'step', turn: 0, direction: -1 })).toBeNull();
        round = focus(round, 'one', 3);
        expect(presentPop.play(round, 'one', { type: 'step', turn: 0, direction: 1 })).toBeNull();
    });

    it('retargets conflicting multiplayer highlights without reserving or automatically grabbing', () => {
        let round = presentPop.createRound(['one', 'two', 'three']);
        round = focus(round, 'one', 0);
        round = focus(round, 'two', 0);
        round = grab(round, 'one', 0);
        expect(state(round).cursors['two']).toBe(1);
        expect(state(round).picks['two']).toBeUndefined();
        expect(state(round).positions['two']).toEqual({ x: presentPosition(1, 3).x - .9, z: presentPosition(1, 3).z + .3 });
        expect(presentPop.play(round, 'two', { type: 'grab', turn: 0, box: 0 })).toBeNull();
        expect(presentPop.play(round, 'one', { type: 'step', turn: 0, direction: 1 })).toBeNull();
        expect(presentPop.play(round, 'one', { type: 'focus', turn: 0, box: 1 })).toBeNull();
        round = grab(round, 'two', 1);
        expect(state(round).positions['three']).toEqual({ x: presentPosition(2, 3).x - .9, z: presentPosition(2, 3).z + .3 });
    });

    it('steps once per joystick deflection and ignores neutral, vertical, and held input', () => {
        const stick = new PresentPopStick();
        expect(stick.sample(0)).toBeNull();
        expect(stick.sample(.2)).toBeNull();
        expect(stick.sample(.8)).toBe(1);
        expect(stick.sample(.9)).toBeNull();
        expect(stick.sample(0)).toBeNull();
        expect(stick.sample(.8)).toBe(1);
        expect(stick.sample(-.8)).toBe(-1);
        expect(stick.sample(-.7)).toBeNull();
        stick.reset();
        expect(stick.sample(-.8)).toBe(-1);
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
        for (const action of [null, {}, { type: 'grab', turn: 1, box: 0 }, { turn: 0, box: 0 }, { type: 'focus', turn: 0, box: -1 }, { type: 'grab', turn: 0, box: .5 },
            { type: 'step', turn: 0, direction: 0 }, { type: 'step', turn: 0, direction: '1' },
            { type: 'focus', turn: 0, box: Infinity }, { type: 'grab', turn: 0, box: NaN }, { type: 'steal', turn: 0, box: 0 },
            { type: 'move', turn: 0, x: NaN, z: 0 }, { type: 'move', turn: 0, x: Infinity, z: 0 },
            { type: 'move', turn: 0, x: 6, z: 0 }, { type: 'move', turn: 0, x: 0, z: 0 }]) {
            expect(presentPop.play(round, 'one', action)).toBeNull();
        }
        expect(presentPop.play(round, 'spectator', { type: 'focus', turn: 0, box: 0 })).toBeNull();
        const nearby = focus(round, 'one', 0);
        vi.setSystemTime(state(round).deadline);
        expect(presentPop.play(nearby, 'one', { type: 'grab', turn: 0, box: 0 })).toBeNull();
        expect(presentPop.play(nearby, 'one', { type: 'step', turn: 0, direction: 1 })).toBeNull();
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
        for (const [i, id] of state(round).safe.entries()) {
            const point = presentPosition(i, 3);
            expect(state(round).positions[id]).toEqual({ x: point.x - .9, z: point.z + .3 });
            expect(state(round).cursors[id]).toBe(i);
        }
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
                vi.setSystemTime(state(round).deadline - 4_000);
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
