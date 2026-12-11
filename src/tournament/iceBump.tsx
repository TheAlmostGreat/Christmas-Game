import { shufflePlayers } from './partyArt';
import { IceArena } from './iceArena';
import { rankCompetitors } from './scoring';
import type { GamePlugin, Round } from './types';

export interface Vector { x: number; z: number }
export interface Penguin extends Vector { alive: boolean }
export interface IceState {
    order: string[];
    players: Record<string, Penguin>;
    moves: Record<string, Vector>;
    turn: number;
    radius: number;
    phase: 'aim' | 'slide' | 'finished';
    deadline: number;
    frames: Record<string, Penguin>[];
    contenders: string[];
    winners: string[];
    eliminated: Record<string, number>;
}

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 12;
export const AIM_MS = 15_000;
export const SLIDE_MS = 2_400;
/** Every penguin's launch arrow is shown for this long before the slide begins. */
export const ARROW_MS = 1_000;
export const iceState = (round: Round): IceState => round.data as IceState;

const round6 = (value: number): number => Math.round(value * 1e6) / 1e6 + 0;

// Bigger groups get a much bigger rink so every penguin starts evenly spaced with room to manoeuvre.
export function rinkRadius(count: number): number { return Math.max(5, 1.5 + count * .75); }

function create(ids: string[], randomize: boolean): Round {
    if (ids.length < MIN_PLAYERS || ids.length > MAX_PLAYERS || new Set(ids).size !== ids.length) {
        throw new Error(`Ice Bump needs ${MIN_PLAYERS} to ${MAX_PLAYERS} different players.`);
    }
    const order = randomize ? shufflePlayers(ids) : [...ids];
    const radius = rinkRadius(order.length), start = radius * .6;
    const players = Object.fromEntries(order.map((id, i) => {
        const angle = i * 2 * Math.PI / order.length;
        return [id, { x: round6(Math.sin(angle) * start), z: round6(-Math.cos(angle) * start), alive: true }];
    }));
    return {
        id: crypto.randomUUID(), gameId: 'ice-bump',
        data: { order, players, moves: {}, turn: 0, radius, phase: 'aim', deadline: Date.now() + AIM_MS, frames: [], contenders: [], winners: [], eliminated: {} }
    };
}

export const allLocked = (data: IceState): boolean => data.order.every((id) => !data.players[id]!.alive || Object.hasOwn(data.moves, id));

function simulate(data: IceState): { players: Record<string, Penguin>; frames: Record<string, Penguin>[] } {
    const players = Object.fromEntries(data.order.map((id) => [id, { ...data.players[id]! }]));
    const velocities = Object.fromEntries(data.order.map((id) => [id, { x: (data.moves[id]?.x ?? 0) * 5, z: (data.moves[id]?.z ?? 0) * 5 }]));
    const frames: Record<string, Penguin>[] = [];
    for (let frame = 0; frame <= 72; frame++) {
        if (frame % 2 === 0) frames.push(Object.fromEntries(data.order.map((id) => [id, { ...players[id]! }])));
        if (frame === 72) break;
        for (const id of data.order) {
            const p = players[id]!, v = velocities[id]!;
            if (!p.alive) continue;
            p.x += v.x / 30; p.z += v.z / 30;
            v.x *= .976; v.z *= .976;
            if (Math.hypot(p.x, p.z) > data.radius) p.alive = false;
        }
        for (let i = 0; i < data.order.length; i++) for (let j = i + 1; j < data.order.length; j++) {
            const a = players[data.order[i]!]!, b = players[data.order[j]!]!;
            if (!a.alive || !b.alive) continue;
            const dx = b.x - a.x, dz = b.z - a.z, distance = Math.hypot(dx, dz);
            if (distance >= 1) continue;
            const nx = distance > .0001 ? dx / distance : 1, nz = distance > .0001 ? dz / distance : 0;
            const overlap = (1 - distance) / 2;
            a.x -= nx * overlap; a.z -= nz * overlap; b.x += nx * overlap; b.z += nz * overlap;
            const va = velocities[data.order[i]!]!, vb = velocities[data.order[j]!]!;
            const relative = (vb.x - va.x) * nx + (vb.z - va.z) * nz;
            if (relative < 0) {
                const impulse = -relative * .9;
                va.x -= impulse * nx; va.z -= impulse * nz;
                vb.x += impulse * nx; vb.z += impulse * nz;
            }
        }
    }
    return { players, frames };
}

export const iceBump: GamePlugin = {
    instructions: 'Aim with the joystick and lock your move, or pull back and release to slide. Knock penguins off the shrinking ice; be the last one standing.',
    id: 'ice-bump',
    name: 'Ice Bump',
    previewPlayerCount: MAX_PLAYERS,
    createRound: (ids) => create(ids, true),
    createPreviewRound: (ids) => create(ids, false),
    addPlayer: (round) => round,
    play: (round, id, action) => {
        const data = iceState(round);
        if (data.phase !== 'aim' || Date.now() >= data.deadline || !Object.hasOwn(data.players, id) || !data.players[id]!.alive
            || Object.hasOwn(data.moves, id) || typeof action !== 'object' || action === null
            || !('turn' in action) || action.turn !== data.turn || !('x' in action) || typeof action.x !== 'number'
            || !('z' in action) || typeof action.z !== 'number' || !Number.isFinite(action.x) || !Number.isFinite(action.z)
            || Math.hypot(action.x, action.z) > 1.001) return null;
        return { round: { ...round, data: { ...data, moves: { ...data.moves, [id]: { x: action.x, z: action.z } } } }, points: 0 };
    },
    tick: (round, now) => {
        const data = iceState(round);
        if (data.phase === 'finished' || (now < data.deadline && !(data.phase === 'aim' && allLocked(data)))) return null;
        if (data.phase === 'aim') {
            const { players, frames } = simulate(data);
            const eliminated = { ...data.eliminated };
            for (const id of data.order) if (data.players[id]!.alive && !players[id]!.alive) eliminated[id] = data.turn;
            return { round: { ...round, data: { ...data, players, eliminated, frames, contenders: data.order.filter((id) => data.players[id]!.alive), phase: 'slide', deadline: now + ARROW_MS + SLIDE_MS } } };
        }
        const radius = Math.max(.5, data.radius - rinkRadius(data.order.length) * .08);
        const players = Object.fromEntries(data.order.map((id) => {
            const p = data.players[id]!;
            return [id, { ...p, alive: p.alive && Math.hypot(p.x, p.z) <= radius }];
        }));
        const alive = data.order.filter((id) => players[id]!.alive);
        const finished = alive.length <= 1;
        const winners = alive.length ? alive : data.order.filter((id) => data.players[id]!.alive).length
            ? data.order.filter((id) => data.players[id]!.alive) : data.contenders;
        const eliminated = { ...data.eliminated };
        for (const id of data.order) if (data.players[id]!.alive && !players[id]!.alive) eliminated[id] = data.turn;
        const next: IceState = { ...data, players, eliminated, radius, turn: data.turn + 1, moves: {}, frames: [],
            phase: finished ? 'finished' : 'aim', deadline: now + AIM_MS, winners: finished ? winners : [] };
        const awards = finished ? Object.fromEntries(data.order.map((id) => [id, winners.includes(id) ? winners.length === 1 ? 5 : 2 : 1])) : undefined;
        const placements = finished ? rankCompetitors(data.order.map((id) => ({ players: [id], value: winners.includes(id) ? data.turn + 1 : eliminated[id] ?? -1 }))) : undefined;
        return { round: { ...round, data: next }, ...(awards ? { awards, placements } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = iceState(round), p = data.players[id];
        if (data.phase !== 'aim' || !p?.alive || Object.hasOwn(data.moves, id)) return null;
        let target: Penguin | undefined;
        for (const other of Object.values(data.players)) {
            if (other !== p && other.alive && (!target || Math.hypot(other.x - p.x, other.z - p.z) < Math.hypot(target.x - p.x, target.z - p.z))) target = other;
        }
        if (!target) return null;
        const x = target.x - p.x, z = target.z - p.z, length = Math.hypot(x, z) || 1;
        return { turn: data.turn, x: x / length * .7, z: z / length * .7 };
    },
    PlayerView: IceArena
};
