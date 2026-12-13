import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { penguinParade } from './penguinParade';
import { advanceRush, createPenguins, moveRush, penguinPosition, rushDifficulty, rushPenguins, RUSH_DURATION, type Penguin, type RushPlayer, type RushState } from './penguinRushSimulation';
import { startPreview, tickPreview } from './preview';
import type { Round } from './types';

const state = (round: Round): RushState => round.data as RushState;
const racer = (x: number, z: number): RushPlayer => ({ x, z, hits: 0, movedAt: 10_000, eliminatedAt: null });
const penguin = (giant = false, z = 0): Penguin => ({ id: 1, spawnAt: 10_000, z, speed: 3, giant });
const setup = (round: Round, racers: Record<string, RushPlayer>, penguins: Penguin[]): Round =>
    ({ ...round, data: { ...state(round), racers, penguins } });

describe('Penguin Parade survival rush', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(10_000); });
    afterEach(() => { vi.useRealTimers(); });

    it('generates a deterministic, irregular flow with giants that gets harder every five seconds', () => {
        const wave = createPenguins(42, 10_000);
        expect(wave).toEqual(createPenguins(42, 10_000));
        expect(wave.every((item) => penguinPosition(item, 10_000) === null)).toBe(true);
        expect(wave.length).toBeGreaterThan(260);
        expect(wave.some((item) => item.giant)).toBe(true);
        expect(new Set(wave.slice(0, 20).map((item) => item.z)).size).toBe(20);
        expect(new Set(wave.slice(1, 20).map((item, index) => item.spawnAt - wave[index]!.spawnAt)).size).toBe(19);
        for (let level = 0; level < 12; level++) {
            expect(rushDifficulty(level * 5_000)).toBe(level);
            const slice = wave.filter((item) => rushDifficulty(item.spawnAt - 10_000) === level);
            if (level > 0) expect(slice.length).toBeGreaterThanOrEqual(8);
        }
        const early = wave.filter((item) => item.spawnAt < 15_000);
        const late = wave.filter((item) => item.spawnAt >= 65_000);
        expect(late.length).toBeGreaterThan(early.length);
        expect(Math.min(...late.map((item) => item.speed))).toBeGreaterThan(Math.max(...early.map((item) => item.speed)));
        for (let level = 0; level < 12; level++) {
            const slice = wave.filter((item) => rushDifficulty(item.spawnAt - 10_000) === level);
            expect(slice.some((item) => item.z < -6.5)).toBe(true);
            expect(slice.some((item) => item.z > 6.5)).toBe(true);
        }
        expect(late.length).toBeGreaterThan(early.length * 2);
        expect(wave.filter((item) => penguinPosition(item, 20_000)).length).toBeGreaterThan(15);
        const first = wave[0]!;
        expect(penguinPosition(first, first.spawnAt - 1)).toBeNull();
        expect(penguinPosition(first, first.spawnAt)!.x).toBe(-9);
        expect(penguinPosition(first, first.spawnAt + 100)!.x).toBeGreaterThan(-9);
        expect(penguinPosition(first, first.spawnAt + 20_000)).toBeNull();
    });

    it('starts every player on the right with distinct positions and no penguins present', () => {
        for (const count of [2, 6, 12]) {
            const data = state(penguinParade.createRound(Array.from({ length: count }, (_, i) => `${i}`)));
            const positions = Object.values(data.racers);
            expect(positions.every((player) => player.x > 0 && player.x < 7 && Math.abs(player.z) < 7)).toBe(true);
            expect(new Set(positions.map(({ x, z }) => `${x},${z}`)).size).toBe(count);
            expect(rushPenguins(data).every((item) => penguinPosition(item, data.startsAt) === null)).toBe(true);
        }
    });

    it('validates player seats, input bounds, speed, and late entrants', () => {
        for (const ids of [['one'], ['one', 'one'], Array.from({ length: 13 }, (_, i) => `${i}`)]) {
            expect(() => penguinParade.createRound(ids)).toThrow('2 to 12');
        }
        const round = setup(penguinParade.createRound(['one', 'two']), { one: racer(-2, 0), two: racer(2, 2) }, []);
        expect(state(round).deadline - state(round).startsAt).toBe(RUSH_DURATION);
        vi.advanceTimersByTime(300);
        expect(penguinParade.addPlayer(round, 'late')).toBe(round);
        expect(penguinParade.play(round, 'outsider', { move: { x: 0, z: 0 } })).toBeNull();
        for (const move of [{ x: NaN, z: 0 }, { x: 8, z: 0 }, { x: -2, z: 3 }]) expect(penguinParade.play(round, 'one', { move })).toBeNull();
        const result = penguinParade.play(round, 'one', { move: { x: -2, z: 1 } })!;
        expect(state(result.round).racers['one']).toMatchObject({ x: -2, z: 1, hits: 0 });
    });

    it('moves toward a pointer target using host time, even when the target comes from a stale client', () => {
        let round = setup(penguinParade.createRound(['one', 'two']), { one: racer(0, 0), two: racer(2, 2) }, []);
        const target = { target: { x: 6, z: 0 } };
        expect(penguinParade.play(round, 'one', target)).toBeNull();
        for (let i = 1; i <= 5; i++) {
            vi.advanceTimersByTime(100);
            round = penguinParade.play(round, 'one', target)!.round;
            expect(state(round).racers['one']!.x).toBeCloseTo(i * .4);
        }
        vi.advanceTimersByTime(10_000);
        round = penguinParade.play(round, 'one', target)!.round;
        expect(state(round).racers['one']!.x).toBeCloseTo(3.2);
    });

    it('accepts held joystick directions with host speed and rejects invalid input', () => {
        let round = setup(penguinParade.createRound(['one', 'two']), { one: racer(0, 0), two: racer(2, 2) }, []);
        vi.advanceTimersByTime(100);
        for (const action of [
            { direction: { x: 1, z: 1 } }, { direction: { x: Infinity, z: 0 } },
            { target: { x: 8, z: 0 } }
        ]) expect(penguinParade.play(round, 'one', action)).toBeNull();
        const direction = { direction: { x: 0, z: -1 } };
        round = penguinParade.play(round, 'one', direction)!.round;
        expect(state(round).racers['one']!.z).toBeCloseTo(-.4);
        vi.advanceTimersByTime(100);
        round = penguinParade.play(round, 'one', direction)!.round;
        expect(state(round).racers['one']!.z).toBeCloseTo(-.8);
        const stopped = penguinParade.play(round, 'one', { direction: { x: 0, z: 0 } })!.round;
        expect(state(stopped).racers['one']).toEqual(state(round).racers['one']);
        expect(penguinParade.play(round, 'outsider', direction)).toBeNull();
    });

    it('applies collisions before accepting a new movement intent', () => {
        const round = setup(penguinParade.createRound(['one', 'two']), { one: racer(0, 0), two: racer(0, 5) }, [penguin()]);
        vi.setSystemTime(12_800);
        const hit = penguinParade.play(round, 'one', { target: { x: -6, z: 0 } })!.round;
        expect(state(hit).racers['one']).toMatchObject({ x: 1.8, hits: 1 });
        vi.advanceTimersByTime(100);
        const moved = penguinParade.play(hit, 'one', { direction: { x: -1, z: 0 } })!.round;
        expect(state(moved).racers['one']!.x).toBeCloseTo(1.8 - (12_900 - state(hit).racers['one']!.movedAt) * .004);
    });

    it('synchronizes the wave from a compact seed rather than transmitting every penguin', () => {
        const round = penguinParade.createRound(Array.from({ length: 12 }, (_, i) => `player-${i}`));
        const copy = JSON.parse(JSON.stringify(round)) as Round;
        expect(state(round).penguins).toBeUndefined();
        expect(JSON.stringify(round).length).toBeLessThan(3_000);
        expect(rushPenguins(state(copy))).toEqual(rushPenguins(state(round)));
        expect(advanceRush(state(copy), 20_000)).toEqual(advanceRush(state(round), 20_000));
    });

    it('pushes stationary players with swept collisions, without changing penguin motion', () => {
        const round = setup(penguinParade.createRound(['one', 'two']), { one: racer(0, 0), two: racer(0, 5) }, [penguin()]);
        const delayed = penguinParade.tick!(round, 14_000)!.round;
        let frequent = round;
        for (let time = 10_100; time <= 14_000; time += 100) frequent = penguinParade.tick!(frequent, time)!.round;
        expect(state(delayed).racers).toEqual(state(frequent).racers);
        expect(state(delayed).racers['one']).toMatchObject({ x: 5.4, z: 0, hits: 3, eliminatedAt: null });
        expect(state(delayed).racers['two']!.hits).toBe(0);
        expect(state(delayed).penguins).toEqual(state(round).penguins);
        expect(penguinPosition(state(delayed).penguins![0]!, 14_000)).toEqual({ x: 3, z: 0 });
    });

    it('giants push harder and can knock players off the platform', () => {
        const round = setup(penguinParade.createRound(['one', 'two']), { one: racer(4, 0), two: racer(0, 5) }, [penguin(true)]);
        const result = penguinParade.tick!(round, 15_000)!;
        expect(state(result.round).racers['one']).toMatchObject({ x: 7.2, hits: 1 });
        expect(state(result.round).racers['one']!.eliminatedAt).not.toBeNull();
        expect(state(result.round).finished).toBe(true);
        expect(state(result.round).winners).toEqual(['two']);
        vi.setSystemTime(15_000);
        expect(penguinParade.play(result.round, 'one', { move: { x: 6, z: 0 } })).toBeNull();
    });

    it('detects players moving into penguins and prevents moving them', () => {
        const round = setup(penguinParade.createRound(['one', 'two']), { one: racer(0, .9), two: racer(0, 5) }, [penguin()]);
        const data = state(round), now = 13_000;
        const result = moveRush(data, 'one', { x: 0, z: .1 }, now);
        expect(result.racers['one']!.x).toBeCloseTo(1.8);
        expect(result.racers['one']!.z).toBeCloseTo(.65);
        expect(result.racers['one']!.hits).toBe(1);
        expect(result.penguins).toEqual(data.penguins);
        expect(advanceRush(result, now).racers['one']!.hits).toBe(1);
    });

    it('does not let a player move through the same penguin after repeated bumps', () => {
        const round = setup(penguinParade.createRound(['one', 'two']), { one: racer(1, 0), two: racer(0, 5) }, [penguin()]);
        let data = state(round);
        for (let i = 1; i <= 3; i++) {
            data = moveRush(data, 'one', { x: -1, z: 0 }, 13_000);
            expect(data.racers['one']!.hits).toBe(i);
            expect(data.racers['one']!.x).toBeGreaterThan(.65);
        }
        const behind = moveRush({ ...data, racers: { ...data.racers, one: racer(-1, 0) } }, 'one', { x: 1, z: 0 }, 13_000);
        expect(behind.racers['one']!.x).toBeLessThan(-.65);
    });

    it('does not grant immunity to another penguin immediately after a hit', () => {
        const round = setup(penguinParade.createRound(['one', 'two']), { one: racer(0, 0), two: racer(0, 5) }, [
            penguin(), { ...penguin(), id: 2, spawnAt: 10_100 }
        ]);
        const result = advanceRush(state(round), 13_500);
        expect(result.racers['one']!.hits).toBeGreaterThanOrEqual(2);
    });

    it('reaches campers at both side edges throughout seeded rounds', () => {
        const initial = state(penguinParade.createRound(['one', 'two']));
        for (const waveSeed of [1, 42, 100, 999]) {
            for (const z of [-7, 7]) {
                const result = advanceRush({
                    ...initial, waveSeed,
                    penguins: createPenguins(waveSeed, initial.startsAt).filter((item) => Math.abs(item.z - z) < .5),
                    racers: { one: racer(-6.9, z), two: racer(0, -z) }
                }, initial.deadline);
                expect(result.racers['one']!.eliminatedAt).not.toBeNull();
            }
        }
    });

    it('continues for sixty seconds with survivors tied and eliminated players ranked by survival', () => {
        const initial = penguinParade.createRound(['one', 'two', 'three', 'four']);
        const round = setup(initial, {
            one: racer(-3, -5), two: racer(0, 5),
            three: { ...racer(8, 0), eliminatedAt: 20_000 },
            four: { ...racer(8, 0), eliminatedAt: 15_000 }
        }, []);
        expect(state(penguinParade.tick!(round, 69_999)!.round).finished).toBe(false);
        const result = penguinParade.tick!(round, 70_000)!;
        expect(result.placements).toEqual([[['one'], ['two']].sort((a, b) => state(round).order.indexOf(a[0]!) - state(round).order.indexOf(b[0]!)), [['three']], [['four']]]);
        expect(penguinParade.tick!(result.round, 80_000)).toBeNull();
    });

    it('ends early if everyone is eliminated and orders simultaneous knockouts as a tie', () => {
        const round = setup(penguinParade.createRound(['one', 'two']), { one: racer(6, 0), two: racer(6, 0) }, [penguin()]);
        const result = penguinParade.tick!(round, 16_000)!;
        expect(state(result.round).finished).toBe(true);
        expect(result.placements).toEqual([state(round).order.map((id) => [id])]);
    });

    it('stops at the decisive knockout even when an update arrives much later', () => {
        const round = setup(penguinParade.createRound(['one', 'two', 'three']), {
            one: racer(4, 0), two: racer(6, 0), three: racer(6, 5)
        }, [penguin(), { ...penguin(false, 5), id: 2, spawnAt: 12_000 }]);
        const result = penguinParade.tick!(round, 20_000)!;
        const data = state(result.round);
        expect(data.finished).toBe(true);
        expect(data.winners).toEqual(['three']);
        expect(data.simulatedAt).toBe(data.racers['two']!.eliminatedAt);
        expect(data.racers['three']!.eliminatedAt).toBeNull();
        expect(result.placements).toEqual([[['three']], [['two']], [['one']]]);
    });

    it('ends immediately when a movement collision leaves one player', () => {
        const round = setup(penguinParade.createRound(['one', 'two']), {
            one: racer(6.7, .9), two: racer(0, 5)
        }, [penguin()]);
        vi.setSystemTime(15_166);
        const result = penguinParade.play(round, 'one', { target: { x: 6.7, z: .1 } })!;
        expect(state(result.round).finished).toBe(true);
        expect(state(result.round).winners).toEqual(['two']);
        expect(result.awards).toEqual({ two: 5 });
    });

    it('renders survival rules and runs a preview to completion', () => {
        let preview = startPreview('penguin-parade');
        const View = penguinParade.PlayerView;
        const html = renderToStaticMarkup(createElement(View, { round: preview.round!, playerId: 'local-preview-player', send: vi.fn() }));
        expect(html).toContain('Survive the penguin rush for 60 seconds');
        expect(html).toContain('Penguin movement');
        expect(html).not.toContain('finish line');
        for (let i = 0; i < 605 && !state(preview.round!).finished; i++) {
            vi.advanceTimersByTime(100);
            preview = tickPreview(preview, Date.now());
        }
        expect(state(preview.round!).finished).toBe(true);
    });

    it('replaces the joystick with a spectator message after elimination', () => {
        const round = setup(penguinParade.createRound(['one', 'two']), {
            one: { ...racer(8, 0), eliminatedAt: 10_000 }, two: racer(0, 0)
        }, []);
        const html = renderToStaticMarkup(createElement(penguinParade.PlayerView, { round, playerId: 'one', send: vi.fn() }));
        expect(html).toContain('Watch the remaining players');
        expect(html).not.toContain('Crossing joystick');
    });
});
