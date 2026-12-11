import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { PerspectiveCamera, Vector3 } from 'three';
import { renderToStaticMarkup } from 'react-dom/server';
import { solsticeSled } from './solsticeSled';
import { createSledPlayback, SLED_COUNTDOWN, SLED_DURATION, SLED_GIFTS, SLED_ICE, SLED_LENGTH, SLED_RAMPS, SLED_STEP, SLED_TREES, sledState, stepSled } from './sledSimulation';
import { sledJoystick } from './sledControls';

afterEach(() => { vi.useRealTimers(); });

function activeRound(ids: string[]) {
    const round = solsticeSled.createRound(ids), data = sledState(round);
    data.startsAt = data.time;
    data.endsAt = data.time + SLED_DURATION;
    return round;
}

describe('Solstice Sled', () => {
    it('steers screen-left with mirrored world coordinates and preserves analog input', () => {
        const camera = new PerspectiveCamera(48, 1, .1, 200);
        camera.position.set(0, 13, -18);
        camera.lookAt(0, .4, 7);
        camera.updateMatrixWorld();
        const data = sledState(activeRound(['a', 'b']));
        const racer = data.racers['a']!;
        Object.assign(racer, { x: 0, z: 0 });
        Object.assign(data.inputs['a']!, sledJoystick(-.5, 0), { updatedAt: data.time });
        const before = new Vector3(-racer.x, 0, racer.z).project(camera).x;
        stepSled(data);
        const after = new Vector3(-racer.x, 0, racer.z).project(camera).x;
        expect(after).toBeLessThan(before);
        expect(racer.x).toBeLessThan(0);
        expect(racer.x).toBeGreaterThan(-.35);
    });

    it('predicts locally, reconciles without snapping, and interpolates remote snapshots', () => {
        const initial = sledState(activeRound(['a', 'b']));
        initial.time = initial.startsAt = 0;
        const playback = createSledPlayback(initial, 'a');
        playback.setInput(1, 0, 0);
        playback.frame(0, 0);
        const start = initial.racers['a']!.x;
        const moving = playback.frame(100, 100).racers['a']!.x;
        expect(moving).toBeGreaterThan(start);
        const snapshot = structuredClone(initial);
        snapshot.time = 100;
        snapshot.racers['a']!.x = start - 1;
        snapshot.racers['b']!.x += 2;
        playback.snapshot(snapshot);
        const reconciled = playback.frame(0, 200);
        expect(reconciled.racers['a']!.x).toBeCloseTo(moving);
        expect(reconciled.racers['b']!.x).toBeCloseTo(initial.racers['b']!.x + 1);
        expect(playback.frame(150, 350).racers['a']!.x).toBeLessThan(moving + 1.05);
        expect(initial.racers['a']!.x).toBe(start);
    });

    it('converges toward host corrections without modifying authoritative state', () => {
        const initial = sledState(activeRound(['a', 'b']));
        initial.time = initial.startsAt = 0;
        const playback = createSledPlayback(initial, 'a');
        playback.setInput(0, 0, 0);
        playback.frame(0, 0);
        const before = playback.frame(100, 100).racers['a']!.x;
        const snapshot = structuredClone(initial);
        snapshot.time = 100;
        snapshot.racers['a']!.x += 1;
        playback.snapshot(snapshot);
        expect(playback.frame(0, 100).racers['a']!.x).toBeCloseTo(before);
        expect(playback.frame(150, 250).racers['a']!.x - before).toBeCloseTo(1 - Math.exp(-1));
        expect(playback.frame(250, 500).racers['a']!.x).toBeGreaterThan(before + .9);
        expect(snapshot.racers['a']!.x).toBe(before + 1);
    });

    it('requires 2–12 distinct players and renders the 3D slope and controls', () => {
        expect(() => solsticeSled.createRound(['a'])).toThrow('2 to 12');
        expect(() => solsticeSled.createRound(['a', 'a'])).toThrow('2 to 12');
        expect(() => solsticeSled.createRound(Array.from({ length: 13 }, (_, i) => `${i}`))).toThrow('2 to 12');
        const round = solsticeSled.createRound(['a', 'b']);
        expect(solsticeSled.addPlayer(round, 'late')).toBe(round);
        const markup = renderToStaticMarkup(createElement(solsticeSled.PlayerView, { round, playerId: 'a', send: vi.fn() }));
        expect(markup).toContain('3D snowy sledding slope');
        expect(markup).toContain('Sled joystick: forward to accelerate, back to slow down');
        expect(markup).toContain('Starting in 10 seconds');
    });

    it('validates input, steers both ways, accelerates forward and brakes without reversing', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        let round = activeRound(['a', 'b']);
        expect(solsticeSled.play(round, 'unknown', { sequence: 1, x: 0, z: 0 })).toBeNull();
        for (const action of [{ sequence: 0, x: 0, z: 0 }, { sequence: 1, x: NaN, z: 0 },
            { sequence: 1, x: 1, z: 1 }, { sequence: 1, x: 2, z: 0 }]) {
            expect(solsticeSled.play(round, 'a', action)).toBeNull();
        }
        round = solsticeSled.play(round, 'a', { sequence: 1, x: 1, z: 0 })!.round;
        expect(solsticeSled.play(round, 'a', { sequence: 1, x: -1, z: 0 })).toBeNull();
        vi.setSystemTime(500); round = solsticeSled.tick!(round, 500)!.round;
        const x = sledState(round).racers['a']!.x;
        expect(x).toBeGreaterThan(-8.75);
        round = solsticeSled.play(round, 'a', { sequence: 2, x: -1, z: 0 })!.round;
        vi.setSystemTime(1000); round = solsticeSled.tick!(round, 1000)!.round;
        expect(sledState(round).racers['a']!.x).toBeLessThan(x);
        round = solsticeSled.play(round, 'a', { sequence: 3, x: 0, z: 1 })!.round;
        const z = sledState(round).racers['a']!.z;
        vi.setSystemTime(1200); round = solsticeSled.tick!(round, 1200)!.round;
        expect(sledState(round).racers['a']!.z).toBeGreaterThan(z);
        const moving = sledState(round).racers['a']!.speed;
        round = solsticeSled.play(round, 'a', { sequence: 4, x: 0, z: -1 })!.round;
        vi.setSystemTime(1300); round = solsticeSled.tick!(round, 1300)!.round;
        expect(sledState(round).racers['a']!.speed).toBeLessThan(moving);
        vi.setSystemTime(1600); round = solsticeSled.tick!(round, 1600)!.round;
        const stopped = sledState(round).racers['a']!.z;
        expect(sledState(round).racers['a']!.speed).toBe(2);
        vi.setSystemTime(1800); round = solsticeSled.tick!(round, 1800)!.round;
        expect(sledState(round).racers['a']!.z).toBeGreaterThan(stopped);
    });

    it('slides untouched players and returns released or stale input to the baseline speed', () => {
        const data = sledState(activeRound(['a', 'b']));
        const initialZ = data.racers['b']!.z;
        Object.assign(data.inputs['a']!, { z: 1, updatedAt: data.time });
        for (let i = 0; i < 10; i++) stepSled(data);
        expect(data.racers['b']!.z).toBeGreaterThan(initialZ);
        const moving = data.racers['a']!.z;
        Object.assign(data.inputs['a']!, { z: 0, updatedAt: data.time });
        stepSled(data);
        expect(data.racers['a']!.z).toBeGreaterThan(moving);
        for (let i = 0; i < 60; i++) stepSled(data);
        expect(data.racers['a']!.speed).toBe(2);
        const stopped = data.racers['a']!.z;
        for (let i = 0; i < 20; i++) stepSled(data);
        expect(data.racers['a']!.z).toBeGreaterThan(stopped);

        Object.assign(data.inputs['a']!, { z: 1, x: 1, updatedAt: data.time });
        for (let i = 0; i < 80; i++) stepSled(data);
        expect(data.racers['a']!.speed).toBe(2);
        const disconnected = { ...data.racers['a']! };
        for (let i = 0; i < 20; i++) stepSled(data);
        expect(data.racers['a']!.x).toBe(disconnected.x);
        expect(data.racers['a']!.z).toBeGreaterThan(disconnected.z);
        expect(data.racers['a']!.speed).toBe(2);
    });

    it('launches downhill from a ramp and collects aerial presents only at height', () => {
        const data = sledState(activeRound(['a', 'b']));
        const racer = data.racers['a']!, ramp = SLED_RAMPS[0], gift = SLED_GIFTS[2];
        Object.assign(racer, { x: gift.x, z: gift.z, y: 0 });
        stepSled(data);
        expect(racer.score).toBe(0);
        Object.assign(racer, { x: ramp.x, z: ramp.z - .1, y: 0, vy: 0 });
        Object.assign(data.inputs['a']!, { z: 1, updatedAt: data.time });
        for (let i = 0; i < 10; i++) stepSled(data);
        expect(racer.y).toBeGreaterThan(0);
        expect(racer.score).toBe(1);
        expect(data.collected).toContain(2);
    });

    it('spins out on trees and ice, then recovers without repeatedly triggering immediately', () => {
        for (const hazard of [SLED_TREES[0], SLED_ICE[0]]) {
            const data = sledState(activeRound(['a', 'b']));
            const racer = data.racers['a']!;
            Object.assign(racer, { x: hazard.x, z: hazard.z });
            Object.assign(data.inputs['a']!, { x: 1, updatedAt: data.time });
            stepSled(data);
            expect(racer.spin).toBeGreaterThan(1);
            const x = racer.x;
            for (let i = 0; i < 10; i++) stepSled(data);
            expect(racer.x).toBe(x);
            Object.assign(data.inputs['a']!, { updatedAt: data.time });
            for (let i = 0; i < 20; i++) stepSled(data);
            expect(racer.spin).toBe(0);
            expect(racer.x).toBeGreaterThan(x);
        }
    });

    it('awards each contested present once to the closest sled and ranks equal scores together', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        let round = activeRound(['a', 'b', 'c']);
        const data = sledState(round), gift = SLED_GIFTS[0];
        Object.assign(data.racers['a']!, { x: gift.x + .7, z: gift.z });
        Object.assign(data.racers['b']!, { x: gift.x, z: gift.z });
        stepSled(data);
        expect(data.racers['b']!.score).toBe(1);
        expect(data.racers['a']!.score).toBe(0);
        data.racers['a']!.score = 1;
        data.time = data.endsAt - SLED_STEP;
        vi.setSystemTime(SLED_DURATION);
        const result = solsticeSled.tick!(round, Date.now())!;
        round = result.round;
        expect(result.placements).toEqual([[['a'], ['b']], [['c']]]);
        expect(solsticeSled.tick!(round, Date.now() + SLED_STEP)).toBeNull();
    });

    it('updates preview bots at most once per host tick and finishes with absent players', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        let round = solsticeSled.createPreviewRound!(['human', 'bot']);
        const action = solsticeSled.previewBotAction!(round, 'bot');
        round = solsticeSled.play(round, 'bot', action)!.round;
        expect(solsticeSled.previewBotAction!(round, 'bot')).toBeNull();
        vi.setSystemTime(100); round = solsticeSled.tick!(round, 100)!.round;
        expect(solsticeSled.previewBotAction!(round, 'bot')).not.toBeNull();
        vi.setSystemTime(SLED_COUNTDOWN + SLED_DURATION); const result = solsticeSled.tick!(round, Date.now())!;
        expect(sledState(result.round).finished).toBe(true);
        expect(result.placements).toBeDefined();
    });

    it('holds host and predicted sleds still for the full countdown, then starts sliding', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        let round = solsticeSled.createRound(['a', 'b']);
        round = solsticeSled.play(round, 'a', { sequence: 1, x: 1, z: 0 })!.round;
        const initial = sledState(round), start = { ...initial.racers['a']! };
        const playback = createSledPlayback(initial, 'a');
        playback.setInput(1, 0, 0);
        playback.frame(0, 0);
        expect(playback.frame(250, 250).racers['a']).toMatchObject(start);
        round = solsticeSled.tick!(round, SLED_COUNTDOWN)!.round;
        expect(sledState(round).racers['a']).toEqual(start);
        round = solsticeSled.tick!(round, SLED_COUNTDOWN + SLED_STEP)!.round;
        expect(sledState(round).racers['a']!.z).toBeGreaterThan(start.z);
        const latePlayback = createSledPlayback(initial, 'a');
        expect(latePlayback.frame(0, SLED_COUNTDOWN - 1).racers['a']).toMatchObject(start);
    });

    it('ends immediately when any sled reaches the finish, including during catch-up', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        const round = activeRound(['a', 'b']), data = sledState(round);
        data.racers['a']!.z = SLED_LENGTH - .05;
        data.racers['b']!.score = 1;
        const result = solsticeSled.tick!(round, 5_000)!;
        expect(sledState(result.round).finished).toBe(true);
        expect(sledState(result.round).time).toBe(SLED_STEP);
        expect(result.placements).toEqual([[['b']], [['a']]]);
        expect(solsticeSled.tick!(result.round, 5_050)).toBeNull();
    });

    it('ends at the finish without any player input', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        const round = solsticeSled.createRound(['a', 'b']);
        const result = solsticeSled.tick!(round, SLED_COUNTDOWN + SLED_DURATION)!;
        const data = sledState(result.round);
        expect(data.finished).toBe(true);
        expect(data.racers['a']!.z).toBe(SLED_LENGTH);
        expect(data.time).toBeLessThan(data.endsAt);
    });

    it('lets preview bots steer and collect presents while the host ticks', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        let round = solsticeSled.createPreviewRound!(['human', 'bot']);
        for (let time = 0; time < 30_000; time += 100) {
            const action = solsticeSled.previewBotAction!(round, 'bot');
            if (action) round = solsticeSled.play(round, 'bot', action)!.round;
            vi.setSystemTime(time + 100);
            round = solsticeSled.tick!(round, time + 100)!.round;
        }
        expect(sledState(round).racers['bot']!.score).toBeGreaterThan(0);
    });
});
