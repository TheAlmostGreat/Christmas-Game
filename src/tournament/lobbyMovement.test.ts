import { describe, expect, it } from 'vitest';
import { decodeLobbyCommands, encodeLobbyCommands, LobbyInterpolation, LobbyPrediction, LobbySimulation, type LobbyCommand } from './lobbyMovement';
import { LOBBY_STEP, lobbyBody, type LobbyInput, type LobbyPosition } from './lobbyPhysics';
import type { Player } from './types';

const players: Player[] = [{ id: 'a', name: 'A', connected: true, score: 0, avatarId: 'harry' }];
const idle: LobbyInput = { left: false, right: false, jump: false };
const right: LobbyInput = { ...idle, right: true };
const commands = (count: number, input = right): LobbyCommand[] => Array.from({ length: count }, (_, index) => ({ sequence: index + 1, input }));

describe('predicted lobby movement', () => {
    it('round-trips compact input batches and rejects invalid or unbounded batches', () => {
        const inputs = commands(8).map((command, buttons) => ({ ...command,
            input: { left: Boolean(buttons & 1), right: Boolean(buttons & 2), jump: Boolean(buttons & 4) } }));
        expect(decodeLobbyCommands(encodeLobbyCommands(inputs))).toEqual(inputs);
        for (const invalid of [null, {}, { sequence: 0, buttons: [2] }, { sequence: 1, buttons: [] },
            { sequence: 1, buttons: [8] }, { sequence: 1, buttons: ['2'] },
            { sequence: Number.MAX_SAFE_INTEGER, buttons: [2] }, { sequence: 1, buttons: Array(181).fill(2) }]) {
            expect(decodeLobbyCommands(invalid)).toBeNull();
        }
    });

    it('moves immediately, preserves quick taps in a delayed packet, and replays only unacknowledged ticks', () => {
        const prediction = new LobbyPrediction({ x: 100, y: 0 });
        const host = new LobbySimulation();
        for (let tick = 0; tick < 15; tick++) prediction.step(tick < 3 ? right : idle, []);
        expect(prediction.body.x).toBeCloseTo(111);
        host.advance(players, .25);
        expect(host.bodies['a']!.x).toBe(100);
        const packet = [...prediction.pending];
        host.enqueue('a', packet);
        host.enqueue('a', packet);
        host.advance(players, 0);
        prediction.reconcile(host.bodies['a']!, []);
        expect(host.bodies['a']!.x).toBeCloseTo(111);
        expect(prediction.body).toEqual(host.bodies['a']);
        expect(prediction.pending).toHaveLength(0);
        host.enqueue('a', packet);
        host.advance(players, .25);
        expect(host.bodies['a']!.x).toBeCloseTo(111);
    });

    it('bounds authoritative movement by elapsed host time rather than packet count', () => {
        const host = new LobbySimulation();
        host.enqueue('a', commands(120));
        host.advance(players, .1);
        expect(host.bodies['a']!.sequence).toBe(6);
        expect(host.bodies['a']!.x).toBeCloseTo(122);
        host.advance(players, 100);
        expect(host.bodies['a']!.sequence).toBe(21);
        expect(() => { host.enqueue('a', commands(181)); }).toThrow('Too many pending lobby inputs');
    });

    it('converges after jittery delivery without replaying duplicate packets or older acknowledgements', () => {
        const prediction = new LobbyPrediction({ x: 100, y: 0 });
        const host = new LobbySimulation();
        const packets: { at: number; commands: LobbyCommand[] }[] = [];
        const snapshots: { at: number; body: LobbyPosition }[] = [];
        for (let tick = 0; tick < 300; tick++) {
            if (tick < 180) prediction.step({ left: tick >= 90 && tick < 120, right: tick < 60, jump: tick === 30 }, []);
            if (tick % 15 === 0 && prediction.pending.length) packets.push({ at: tick + (tick % 30 ? 18 : 6), commands: [...prediction.pending] });
            for (const packet of packets.filter((item) => item.at === tick)) host.enqueue('a', packet.commands);
            host.advance(players, LOBBY_STEP);
            if (tick % 12 === 0) snapshots.push({ at: tick + (tick % 24 ? 6 : 16), body: { ...host.bodies['a']! } });
            for (const snapshot of snapshots.filter((item) => item.at === tick)) prediction.reconcile(snapshot.body, []);
            prediction.display(LOBBY_STEP);
        }
        expect(prediction.pending).toHaveLength(0);
        expect(prediction.body.x).toBeCloseTo(host.bodies['a']!.x);
        expect(prediction.body.y).toBe(0);
        expect(host.bodies['a']!.x).toBeCloseTo(210);
        expect(host.bodies['a']!.sequence).toBe(180);
    });

    it('uses shared jump and stacking physics and settles abandoned airborne players', () => {
        const host = new LobbySimulation();
        host.bodies['a'] = lobbyBody({ x: 100, y: 105, vy: -100, grounded: false });
        const support: Player = { ...players[0]!, id: 'b' };
        host.bodies['b'] = lobbyBody({ x: 100, y: 0 });
        const prediction = new LobbyPrediction(host.bodies['a']);
        prediction.step(idle, [host.bodies['b']]);
        host.enqueue('a', prediction.pending);
        host.advance([...players, support], LOBBY_STEP);
        expect(prediction.body).toEqual(host.bodies['a']);
        for (let tick = 0; tick < 120; tick++) host.advance([...players, support], LOBBY_STEP);
        expect(host.bodies['a'].y).toBe(100);
        host.advance([{ ...players[0]!, connected: false }, support], LOBBY_STEP);
        expect(host.bodies['a']).toBeUndefined();
    });

    it('bounds prediction history during an outage and eases small host corrections', () => {
        const prediction = new LobbyPrediction({ x: 100, y: 0 });
        for (let tick = 0; tick < 600; tick++) prediction.step(right, []);
        expect(prediction.pending).toHaveLength(180);
        expect(prediction.body.x).toBeCloseTo(760);
        prediction.reconcile({ ...prediction.body, x: 750 }, []);
        expect(prediction.display(0).x).toBeCloseTo(760);
        expect(prediction.display(.5).x).toBeCloseTo(750, 1);
        prediction.step(idle, []);
        expect(prediction.pending).toHaveLength(1);
    });

    it('does not let retransmitted old commands keep an abandoned jumper suspended', () => {
        const host = new LobbySimulation();
        const packet = commands(1, { ...idle, jump: true });
        host.enqueue('a', packet);
        host.advance(players, LOBBY_STEP);
        expect(host.bodies['a']!.y).toBeGreaterThan(0);
        for (let tick = 0; tick < 120; tick++) {
            host.enqueue('a', packet);
            host.advance(players, LOBBY_STEP);
        }
        expect(host.bodies['a']).toMatchObject({ y: 0, grounded: true, sequence: 1 });
    });
});

describe('lobby snapshot interpolation', () => {
    it('does not turn batched input delivery into stop-start remote movement', () => {
        const interpolation = new LobbyInterpolation();
        const samples: number[] = [];
        for (let now = 0; now <= 1200; now += 10) {
            if (now % 200 === 0) {
                const sequence = Math.floor(now / 250) * 15;
                interpolation.push({ a: { x: 100 + sequence * LOBBY_STEP * 220, y: 0,
                    sequence, moving: true, facing: 1, grounded: true } }, now, now);
            }
            if (now >= 500) samples.push(interpolation.sample(now)['a']!.x);
        }
        for (let index = 1; index < samples.length; index++) expect(samples[index]! - samples[index - 1]!).toBeCloseTo(2.2);
    });

    it('renders continuous motion across irregular packet arrivals using host timestamps', () => {
        const interpolation = new LobbyInterpolation();
        const arrivals = [{ time: 0, received: 0 }, { time: 200, received: 280 }, { time: 400, received: 410 },
            { time: 600, received: 770 }, { time: 800, received: 840 }, { time: 1000, received: 1080 }];
        const samples: number[] = [];
        for (let now = 0; now <= 1200; now += 10) {
            for (const arrival of arrivals.filter((item) => item.received === now)) {
                interpolation.push({ a: { x: 100 + arrival.time * .22, y: 0, grounded: true, moving: true } }, arrival.time, now);
            }
            if (now >= 300) samples.push(interpolation.sample(now)['a']!.x);
        }
        for (let index = 1; index < samples.length; index++) expect(samples[index]! - samples[index - 1]!).toBeCloseTo(2.2);
    });

    it('ignores stale snapshots and bounds extrapolation when updates stop', () => {
        const interpolation = new LobbyInterpolation();
        interpolation.push({ a: { x: 100, y: 0, moving: true, facing: 1, grounded: true } }, 0, 0);
        interpolation.push({ a: { x: 144, y: 0, moving: true, facing: 1, grounded: true } }, 200, 200);
        interpolation.push({ a: { x: 0, y: 0 } }, 100, 300);
        expect(interpolation.sample(550)['a']!.x).toBeCloseTo(155);
        expect(interpolation.sample(10000)['a']!.x).toBeCloseTo(166);
    });

    it('eases clock-offset improvements instead of snapping when a faster packet arrives', () => {
        const interpolation = new LobbyInterpolation();
        interpolation.push({ a: { x: 100, y: 0, moving: true, grounded: true } }, 0, 100);
        interpolation.push({ a: { x: 144, y: 0, moving: true, grounded: true } }, 200, 300);
        const before = interpolation.sample(590)['a']!.x;
        interpolation.push({ a: { x: 188, y: 0, moving: true, grounded: true } }, 400, 420);
        const after = interpolation.sample(600)['a']!.x;
        expect(after - before).toBeGreaterThan(0);
        expect(after - before).toBeLessThan(3);
    });
});
