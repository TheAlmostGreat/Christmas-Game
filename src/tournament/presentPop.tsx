import { useEffect, useState } from 'react';
import { shufflePlayers } from './partyArt';
import PartyArena, { type ArenaPoint } from './PartyArena';
import { rankCompetitors } from './scoring';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/flash-games.css';

export interface PopState {
    order: string[];
    safe: string[];
    turn: number;
    phase: 'grabbing' | 'exploding' | 'finished';
    available: number[];
    picks: Record<string, number>;
    deadline: number;
    bursts: { player: string; box: number; phrase: string }[];
    eliminated: Record<string, number>;
    positions: Record<string, ArenaPoint>;
}

const GRAB_MS = 10_000;
const EXPLOSION_MS = 3_000;
const colors = ['#d83c4c', '#28765a', '#f4c944', '#7dbbd5'];
const phrases = ['Merry Christmas!', 'Have a blast this Christmas!', 'Sleigh you later!', 'Ho ho BOOM!'];
const state = (round: Round): PopState => round.data as PopState;
const boxesFor = (count: number): number[] => Array.from({ length: count }, (_, i) => i);

export function presentPosition(box: number): ArenaPoint & { y: number } {
    const stack = Math.floor(box / 2), angle = (stack - 1) * Math.PI * 2 / 5;
    const radius = stack === 0 ? 0 : .85;
    return { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius, y: box % 2 * .8 };
}

const inReach = (a: ArenaPoint, b: ArenaPoint): boolean => Math.hypot(a.x - b.x, a.z - b.z) <= 1.8;
const boxPosition = (data: PopState, box: number): ArenaPoint & { y: number } => presentPosition(data.available.indexOf(box));
const spawnPositions = (ids: string[]): Record<string, ArenaPoint> => Object.fromEntries(ids.map((id, i) => {
    const angle = i * Math.PI * 2 / ids.length;
    return [id, { x: Math.sin(angle) * 4, z: Math.cos(angle) * 4 }];
}));

function PopView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const [clock, setClock] = useState(Date.now);
    useEffect(() => {
        const timer = window.setInterval(() => { setClock(Date.now()); }, 100);
        return () => { window.clearInterval(timer); };
    }, []);
    if (!data.order.includes(playerId)) return <p>This contest is underway. You can play in the next game.</p>;
    const now = clock - hostClockOffset;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const active = data.phase === 'grabbing' && data.safe.includes(playerId) && now < data.deadline;
    const canGrab = active && data.picks[playerId] === undefined;
    const nearby = data.available.find((box) => inReach(data.positions[playerId]!, boxPosition(data, box)));
    const age = Math.max(0, (now - (data.deadline - EXPLOSION_MS)) / 1000);
    return <section className="flash-game present-pop">
        <p>Grab one present from the center pile. Everyone chooses together! After 10 seconds, unclaimed gifts are assigned automatically, then some explode. Last survivor wins.</p>
        <p><strong>{data.safe.length} players left · Round {data.turn + 1} · {data.phase === 'grabbing' ? `${Math.max(0, Math.ceil((data.deadline - now) / 1000))} seconds to grab` : data.phase === 'finished' ? 'Game over' : 'Christmas confetti blast!'}</strong></p>
        <p role="status">{data.phase === 'finished' ? data.safe.includes(playerId) ? 'You win!' : `${name(data.safe[0]!)} wins!`
            : !data.safe.includes(playerId) ? 'You are out. Watch the others play!'
                : data.phase === 'exploding' ? 'Safe! Get ready for the next pile.'
                    : data.picks[playerId] !== undefined ? 'Present grabbed! Watch the others choose.'
                        : 'Walk to the pile and grab a present!'}</p>
        {data.phase === 'exploding' && <p role="status">{data.bursts.map((burst) => `${name(burst.player)}: ${burst.phrase}`).join(' ')}</p>}
        <PartyArena players={players} label="Present Pop arena: first-person view. Move to the center pile and grab one present."
            size={6} playerId={playerId} firstPerson cameraResetKey={data.turn} walking
            actors={data.order.map((id) => ({
                id, ...data.positions[id]!, label: name(id), color: data.safe.includes(id) ? '#d83c4c' : '#777777',
                ...(data.eliminated[id] !== undefined ? { ragdoll: data.eliminated[id] === data.turn ? age : 3 } : {})
            }))}
            bursts={data.phase === 'exploding' ? data.bursts.map((burst) => ({
                id: `${data.turn}-${burst.player}`, ...data.positions[burst.player]!, phrase: burst.phrase, age
            })) : []}
            props={[
                ...data.available.map((box) => ({ id: `box-${box}`, kind: 'gift' as const, ...boxPosition(data, box), color: colors[box % colors.length]! })),
                ...Object.entries(data.picks).filter(([id]) => data.phase === 'grabbing' || !data.bursts.some((burst) => burst.player === id)).map(([id, box]) => ({
                    id: `held-${id}`, kind: 'gift' as const,
                    x: data.positions[id]!.x * .85, z: data.positions[id]!.z * .85,
                    y: .65, width: .45, height: .45, depth: .45, color: colors[box % colors.length]!
                }))
            ]}
            onMove={active ? (point) => {
                const current = data.positions[playerId]!, distance = Math.hypot(point.x - current.x, point.z - current.z);
                if (!distance) return;
                const step = Math.min(1.4, distance) / distance;
                send({ type: 'move', turn: data.turn, x: current.x + (point.x - current.x) * step, z: current.z + (point.z - current.z) * step });
            } : undefined}
            onSelect={canGrab ? (id) => {
                const match = /^box-(\d+)$/.exec(id);
                if (match) send({ turn: data.turn, box: Number(match[1]) });
            } : undefined} />
        {canGrab && <button type="button" disabled={nearby === undefined} onClick={() => { if (nearby !== undefined) send({ turn: data.turn, box: nearby }); }}>Grab nearby present</button>}
    </section>;
}

function explode(round: Round, now: number): Round {
    const data = state(round), available = [...data.available], picks = { ...data.picks };
    for (const id of data.safe) {
        if (picks[id] !== undefined) continue;
        const index = Math.floor(Math.random() * available.length);
        picks[id] = available.splice(index, 1)[0]!;
    }
    // Choose only after grabs close, so no client can discover a dangerous gift early.
    const victims = shufflePlayers(data.safe).slice(0, Math.max(1, Math.floor(data.safe.length / 3)));
    const bursts = victims.map((player, i) => ({ player, box: picks[player]!, phrase: phrases[(data.turn + i) % phrases.length]! }));
    return { ...round, data: {
        ...data, picks, available: [], phase: 'exploding', deadline: now + EXPLOSION_MS, bursts,
        safe: data.safe.filter((id) => !victims.includes(id)),
        eliminated: { ...data.eliminated, ...Object.fromEntries(victims.map((id) => [id, data.turn])) }
    } satisfies PopState };
}

export const presentPop: GamePlugin = {
    id: 'present-pop',
    name: 'Present Pop',
    previewPlayerCount: 4,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Present Pop needs 2 to 12 different players.');
        const order = shufflePlayers(ids);
        return { id: crypto.randomUUID(), gameId: 'present-pop', data: {
            order, safe: [...order], turn: 0, phase: 'grabbing', available: boxesFor(ids.length),
            picks: {}, deadline: Date.now() + GRAB_MS, bursts: [], eliminated: {}, positions: spawnPositions(order)
        } satisfies PopState };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round), now = Date.now();
        if (data.phase !== 'grabbing' || now >= data.deadline || !data.safe.includes(playerId)
            || typeof action !== 'object' || action === null || !('turn' in action) || action.turn !== data.turn) return null;
        if ('type' in action && action.type === 'move') {
            if (!('x' in action) || !('z' in action) || typeof action.x !== 'number' || typeof action.z !== 'number'
                || !Number.isFinite(action.x) || !Number.isFinite(action.z) || Math.abs(action.x) > 5.5 || Math.abs(action.z) > 5.5
                || Math.hypot(action.x - data.positions[playerId]!.x, action.z - data.positions[playerId]!.z) > 1.5) return null;
            return { round: { ...round, data: { ...data, positions: { ...data.positions, [playerId]: { x: action.x, z: action.z } } } }, points: 0 };
        }
        if (data.picks[playerId] !== undefined || !('box' in action) || typeof action.box !== 'number' || !Number.isInteger(action.box)
            || !data.available.includes(action.box) || !inReach(data.positions[playerId]!, boxPosition(data, action.box))) return null;
        const next = { ...round, data: { ...data, picks: { ...data.picks, [playerId]: action.box }, available: data.available.filter((box) => box !== action.box) } };
        return { round: Object.keys(next.data.picks).length === data.safe.length ? explode(next, now) : next, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.phase === 'finished' || now < data.deadline) return null;
        if (data.phase === 'grabbing') return { round: explode(round, now) };
        if (data.safe.length === 1) {
            const placements = rankCompetitors(data.order.map((id) => ({ players: [id], value: data.eliminated[id] ?? data.turn + 1 })));
            return { round: { ...round, data: { ...data, phase: 'finished' } }, awards: { [data.safe[0]!]: 5 }, placements };
        }
        return { round: { ...round, data: {
            ...data, turn: data.turn + 1, phase: 'grabbing', available: boxesFor(data.safe.length),
            picks: {}, bursts: [], deadline: now + GRAB_MS, positions: { ...data.positions, ...spawnPositions(data.safe) }
        } satisfies PopState } };
    },
    previewBotAction: (round, id) => {
        const data = state(round);
        if (data.phase !== 'grabbing' || !data.safe.includes(id) || Date.now() >= data.deadline) return null;
        const returning = data.picks[id] !== undefined;
        const box = data.available[0]!, target = returning ? spawnPositions(data.safe)[id]! : boxPosition(data, box), position = data.positions[id]!;
        const distance = Math.hypot(target.x - position.x, target.z - position.z);
        if (returning && distance < .1) return null;
        if (!returning && inReach(position, target)) return { turn: data.turn, box };
        const step = Math.min(1.4, distance) / distance;
        return { type: 'move', turn: data.turn, x: position.x + (target.x - position.x) * step, z: position.z + (target.z - position.z) * step };
    },
    PlayerView: PopView
};
