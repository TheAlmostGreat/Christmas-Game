import { rankCompetitors } from './scoring';
import type { Round } from './types';

export const SLED_COUNTDOWN = 10_000;
export const SLED_DURATION = 120_000;
export const SLED_STEP = 50;
export const SLED_WIDTH = 12;
export const SLED_LENGTH = 180;
export const SLED_RAMPS = [{ x: -6, z: 16 }, { x: 5, z: 36 }, { x: -4, z: 57 }, { x: 6, z: 75 },
    { x: -6, z: 101 }, { x: 5, z: 124 }, { x: -4, z: 148 }, { x: 6, z: 166 }] as const;
export const SLED_TREES = [{ x: 0, z: 12 }, { x: 8, z: 25 }, { x: -8, z: 32 }, { x: 1, z: 47 }, { x: 8, z: 63 }, { x: -8, z: 72 },
    { x: 0, z: 96 }, { x: 8, z: 114 }, { x: -8, z: 138 }, { x: 1, z: 157 }, { x: -8, z: 173 }] as const;
export const SLED_ICE = [{ x: -2, z: 23 }, { x: 6, z: 49 }, { x: -5, z: 80 },
    { x: -2, z: 109 }, { x: 6, z: 140 }, { x: -5, z: 170 }] as const;
export const SLED_GIFTS = [
    { x: -8, z: 8, y: .5 }, { x: 4, z: 9, y: .5 }, { x: -6, z: 19, y: 2.7 },
    { x: 3, z: 20, y: .5 }, { x: 10, z: 30, y: .5 }, { x: -3, z: 30, y: .5 },
    { x: 5, z: 39, y: 2.7 }, { x: -9, z: 43, y: .5 }, { x: 0, z: 42, y: .5 },
    { x: 9, z: 54, y: .5 }, { x: -4, z: 60, y: 2.7 }, { x: 3, z: 65, y: .5 },
    { x: -10, z: 67, y: .5 }, { x: 6, z: 78, y: 2.7 }, { x: 0, z: 84, y: .5 },
    { x: -9, z: 87, y: .5 }, { x: 10, z: 87, y: .5 },
    { x: -6, z: 104, y: 2.7 }, { x: 3, z: 106, y: .5 }, { x: 10, z: 116, y: .5 },
    { x: 5, z: 127, y: 2.7 }, { x: -9, z: 131, y: .5 }, { x: 0, z: 133, y: .5 },
    { x: -4, z: 151, y: 2.7 }, { x: 9, z: 153, y: .5 }, { x: -10, z: 160, y: .5 },
    { x: 6, z: 169, y: 2.7 }, { x: 0, z: 175, y: .5 }, { x: -9, z: 177, y: .5 }
] as const;

export interface SledInput { x: number; z: number; sequence: number; updatedAt: number }
export interface SledRacer {
    x: number; z: number; y: number; vy: number; speed: number; score: number;
    spin: number; hazardCooldown: number; rampCooldown: number;
}
export interface SledState {
    order: string[]; racers: Record<string, SledRacer>; inputs: Record<string, SledInput>;
    collected: number[]; time: number; startsAt: number; endsAt: number; finished: boolean;
}
export const sledState = (round: Round): SledState => round.data as SledState;
const clamp = (n: number, min: number, max: number): number => Math.max(min, Math.min(max, n));

export function createSledRound(ids: string[]): Round {
    if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Solstice Sled needs 2 to 12 different players.');
    const now = Date.now();
    return { id: crypto.randomUUID(), gameId: 'solstice-sled', data: {
        order: [...ids], racers: Object.fromEntries(ids.map((id, i) => [id, {
            x: (i % 6 - 2.5) * 3.5, z: Math.floor(i / 6) * 2, y: 0, vy: 0, speed: 0, score: 0, spin: 0, hazardCooldown: 0, rampCooldown: 0
        }])), inputs: Object.fromEntries(ids.map((id) => [id, { x: 0, z: 0, sequence: 0, updatedAt: now - 1000 }])),
        collected: [], time: now, startsAt: now + SLED_COUNTDOWN, endsAt: now + SLED_COUNTDOWN + SLED_DURATION, finished: false
    } satisfies SledState };
}

/** Advance one racer using the same fixed-step physics on host and client. */
export function stepSledRacer(racer: SledRacer, input: SledInput, time: number): void {
    const dt = SLED_STEP / 1000;
    racer.spin = Math.max(0, racer.spin - dt);
    racer.hazardCooldown = Math.max(0, racer.hazardCooldown - dt);
    racer.rampCooldown = Math.max(0, racer.rampCooldown - dt);
    const active = time - input.updatedAt <= 700 && racer.spin <= 0;
    const oldZ = racer.z;
    const throttle = active ? input.z : 0;
    racer.speed = clamp(racer.speed + (throttle > 0 ? throttle * 24 : throttle < 0 ? throttle * 20 : -4) * dt, 2, 8);
    racer.x = clamp(racer.x + (active ? input.x : 0) * 7 * dt, -SLED_WIDTH, SLED_WIDTH);
    racer.z = clamp(racer.z + racer.speed * dt, 0, SLED_LENGTH);
    if (racer.z === SLED_LENGTH) racer.speed = 0;
    if (racer.y === 0 && racer.rampCooldown === 0 && racer.z > oldZ && SLED_RAMPS.some((r) =>
        Math.abs(r.x - racer.x) < 1.5 && oldZ <= r.z && racer.z >= r.z)) {
        racer.vy = 7.5; racer.rampCooldown = 1.5;
    }
    if (racer.vy !== 0 || racer.y > 0) {
        racer.y = Math.max(0, racer.y + racer.vy * dt);
        racer.vy -= 9 * dt;
        if (racer.y === 0 && racer.vy < 0) racer.vy = 0;
    }
    if (racer.y < .6 && racer.hazardCooldown === 0 &&
        (SLED_TREES.some((p) => Math.hypot(p.x - racer.x, p.z - racer.z) < 1.15)
            || SLED_ICE.some((p) => Math.hypot(p.x - racer.x, p.z - racer.z) < 1.6))) {
        racer.spin = 1.25; racer.hazardCooldown = 2.5;
    }
}

/** Advance one fixed host step; positions and scores are never supplied by clients. */
export function stepSled(data: SledState): void {
    if (data.time < data.startsAt) {
        data.time += SLED_STEP;
        return;
    }
    for (const id of data.order) {
        stepSledRacer(data.racers[id]!, data.inputs[id]!, data.time);
    }
    // Each gift goes to the closest eligible sled; stable order breaks exact simultaneous ties.
    for (const [index, gift] of SLED_GIFTS.entries()) {
        if (data.collected.includes(index)) continue;
        const contenders = data.order.map((id) => {
            const r = data.racers[id]!;
            return { id, distance: Math.hypot(r.x - gift.x, r.z - gift.z, r.y + .5 - gift.y) };
        }).filter((entry) => entry.distance < 1.15).sort((a, b) => a.distance - b.distance);
        if (contenders[0]) { data.racers[contenders[0].id]!.score++; data.collected.push(index); }
    }
    data.time += SLED_STEP;
}

export function tickSled(round: Round, now: number): ReturnType<NonNullable<import('./types').GamePlugin['tick']>> {
    const previous = sledState(round);
    if (previous.finished || now < previous.time + SLED_STEP) return null;
    const data = structuredClone(previous);
    const steps = Math.floor((Math.min(now, data.endsAt) - data.time) / SLED_STEP);
    for (let i = 0; i < steps; i++) {
        stepSled(data);
        if (data.order.some((id) => data.racers[id]!.z >= SLED_LENGTH)) break;
    }
    if (now >= data.endsAt || data.order.some((id) => data.racers[id]!.z >= SLED_LENGTH)) {
        data.finished = true;
        return { round: { ...round, data }, placements: rankCompetitors(data.order.map((id) => ({ players: [id], value: data.racers[id]!.score }))) };
    }
    return { round: { ...round, data } };
}

/** Convert screen-relative controls to the world axes seen by the downhill camera. */
interface SledControl { x: number; z: number; time: number }

/** Client-only prediction and delayed snapshot interpolation; scores remain authoritative. */
export function createSledPlayback(initial: SledState, playerId: string): {
    setInput: (x: number, z: number, time: number) => void;
    snapshot: (state: SledState) => void;
    frame: (elapsed: number, hostNow: number) => SledState;
} {
    let latest = initial;
    let snapshots = [initial];
    let predicted = initial.racers[playerId] ? { ...initial.racers[playerId] } : undefined;
    let previous = predicted ? { ...predicted } : undefined;
    let simulationTime = initial.time;
    let accumulator = 0;
    let started = false;
    const correction = { x: 0, y: 0, z: 0 };
    let controls: SledControl[] = [];
    const inputAt = (time: number, state: SledState): SledInput => {
        const control = controls.findLast((entry) => entry.time <= time);
        const hostInput = state.inputs[playerId]!;
        return control ? { ...hostInput, x: control.x, z: control.z, updatedAt: control.time } : hostInput;
    };
    return {
        setInput: (x, z, time) => { controls.push({ x, z, time }); },
        snapshot: (state) => {
            if (state.time < latest.time) return;
            const newer = state.time > latest.time || (state.finished && !latest.finished);
            latest = state;
            if (!newer) return;
            snapshots.push(state);
            snapshots = snapshots.filter((entry) => entry.time >= state.time - 2000).slice(-80);
            const authoritative = state.racers[playerId];
            if (predicted && previous && authoritative) {
                const next = { ...authoritative };
                const targetTime = Math.max(state.time, simulationTime);
                // Bound catch-up after a suspended tab or a prolonged disconnect.
                let time = Math.max(state.time, targetTime - 2000);
                for (; time + SLED_STEP <= targetTime && !state.finished; time += SLED_STEP) {
                    if (time >= state.startsAt && time < state.endsAt) stepSledRacer(next, inputAt(time, state), time);
                }
                const alpha = accumulator / SLED_STEP;
                correction.x += previous.x + (predicted.x - previous.x) * alpha - next.x;
                correction.y += previous.y + (predicted.y - previous.y) * alpha - next.y;
                correction.z += previous.z + (predicted.z - previous.z) * alpha - next.z;
                predicted = next;
                previous = { ...next };
                simulationTime = targetTime;
            }
            // Retain the last control preceding the oldest useful snapshot for replay.
            const before = controls.findLastIndex((entry) => entry.time <= state.time - 2000);
            if (before > 0) controls = controls.slice(before);
        },
        frame: (elapsed, hostNow) => {
            const dt = Math.min(Math.max(elapsed, 0), 250);
            if (!started) {
                started = true;
                if (predicted && previous && !latest.finished) {
                    simulationTime = Math.max(latest.time, hostNow - 2000);
                    while (simulationTime + SLED_STEP <= hostNow) {
                        if (simulationTime >= latest.startsAt && simulationTime < latest.endsAt) stepSledRacer(predicted, inputAt(simulationTime, latest), simulationTime);
                        simulationTime += SLED_STEP;
                    }
                    previous = { ...predicted };
                }
            }
            if (predicted && previous && !latest.finished) {
                accumulator += dt;
                while (accumulator >= SLED_STEP) {
                    previous = { ...predicted };
                    if (simulationTime >= latest.startsAt && simulationTime < latest.endsAt) stepSledRacer(predicted, inputAt(simulationTime, latest), simulationTime);
                    simulationTime += SLED_STEP;
                    accumulator -= SLED_STEP;
                }
            }
            const decay = Math.exp(-dt / 150);
            correction.x *= decay; correction.y *= decay; correction.z *= decay;
            const renderTime = hostNow - 150;
            const older = snapshots.findLast((entry) => entry.time <= renderTime) ?? snapshots[0]!;
            const newer = snapshots.find((entry) => entry.time > renderTime) ?? older;
            const blend = newer.time === older.time ? 0 : Math.max(0, Math.min(1, (renderTime - older.time) / (newer.time - older.time)));
            const racers = { ...latest.racers };
            for (const id of latest.order) {
                const a = older.racers[id], b = newer.racers[id];
                if (!a || !b) continue;
                racers[id] = { ...latest.racers[id]!, x: a.x + (b.x - a.x) * blend,
                    y: a.y + (b.y - a.y) * blend, z: a.z + (b.z - a.z) * blend };
            }
            if (predicted && previous && latest.racers[playerId]) {
                const alpha = accumulator / SLED_STEP;
                racers[playerId] = { ...latest.racers[playerId],
                    x: previous.x + (predicted.x - previous.x) * alpha + correction.x,
                    y: previous.y + (predicted.y - previous.y) * alpha + correction.y,
                    z: previous.z + (predicted.z - previous.z) * alpha + correction.z,
                    spin: predicted.spin };
            }
            return { ...latest, racers };
        }
    };
}
