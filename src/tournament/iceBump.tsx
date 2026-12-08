import { fourPlayers } from './partyArt';
import { IceArena } from './iceArena';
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
}

const STARTS: Vector[] = [{ x: 0, z: -3 }, { x: 3, z: 0 }, { x: 0, z: 3 }, { x: -3, z: 0 }];
export const AIM_MS = 15_000;
export const SLIDE_MS = 2_400;
export const iceState = (round: Round): IceState => round.data as IceState;

function create(order: string[]): Round {
    return {
        id: crypto.randomUUID(), gameId: 'ice-bump',
        data: { order, players: Object.fromEntries(order.map((id, i) => [id, { ...STARTS[i]!, alive: true }])),
            moves: {}, turn: 0, radius: 5, phase: 'aim', deadline: Date.now() + AIM_MS, frames: [], contenders: [], winners: [] }
    };
}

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
    id: 'ice-bump',
    name: 'Ice Bump',
    playerCount: 4,
    createRound: (ids) => create(fourPlayers(ids)),
    createPreviewRound: (ids) => create(fourPlayers(ids, false)),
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
        if (data.phase === 'finished' || now < data.deadline) return null;
        if (data.phase === 'aim') {
            const { players, frames } = simulate(data);
            return { round: { ...round, data: { ...data, players, frames, contenders: data.order.filter((id) => data.players[id]!.alive), phase: 'slide', deadline: now + SLIDE_MS } } };
        }
        const radius = Math.max(.5, data.radius - .4);
        const players = Object.fromEntries(data.order.map((id) => {
            const p = data.players[id]!;
            return [id, { ...p, alive: p.alive && Math.hypot(p.x, p.z) <= radius }];
        }));
        const alive = data.order.filter((id) => players[id]!.alive);
        const finished = alive.length <= 1;
        const winners = alive.length ? alive : data.order.filter((id) => data.players[id]!.alive).length
            ? data.order.filter((id) => data.players[id]!.alive) : data.contenders;
        const next: IceState = { ...data, players, radius, turn: data.turn + 1, moves: {}, frames: [],
            phase: finished ? 'finished' : 'aim', deadline: now + AIM_MS, winners: finished ? winners : [] };
        const awards = finished ? Object.fromEntries(data.order.map((id) => [id, winners.includes(id) ? winners.length === 1 ? 5 : 2 : 1])) : undefined;
        return { round: { ...round, data: next }, ...(awards ? { awards } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = iceState(round), p = data.players[id];
        if (data.phase !== 'aim' || !p?.alive || Object.hasOwn(data.moves, id)) return null;
        const target = data.order.map((key) => data.players[key]!).find((other) => other !== p && other.alive);
        if (!target) return null;
        const x = target.x - p.x, z = target.z - p.z, length = Math.hypot(x, z) || 1;
        return { turn: data.turn, x: x / length * .7, z: z / length * .7 };
    },
    PlayerView: IceArena
};
