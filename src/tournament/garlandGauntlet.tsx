import { useEffect, useState } from 'react';
import { PartyArena, type ArenaPoint } from './PartyArena';
import { shufflePlayers } from './partyArt';
import { rankCompetitors } from './scoring';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/garland-gauntlet.css';

type Height = 'high' | 'low';
type Dodge = 'duck' | 'jump';
interface Team { players: string[]; alive: string[] }
interface GauntletState {
    teams: Team[];
    positions: Record<string, ArenaPoint>;
    movedAt: Record<string, number>;
    turn: number;
    phase: 'ready' | 'sweep';
    height: Height;
    choices: Record<string, { dodge: Dodge; at: number }>;
    checked: string[];
    angle: number;
    deadline: number;
    finished: boolean;
    winners: number[];
}

const MAX_TURNS = 8, READY_MS = 2_000, POSE_MS = 900, TAU = Math.PI * 2;
const state = (round: Round): GauntletState => round.data as GauntletState;
const randomHeight = (): Height => Math.random() < .5 ? 'high' : 'low';
const duration = (turn: number): number => Math.max(2_200, 4_000 - turn * 200);
const polarAngle = (point: ArenaPoint): number => (Math.atan2(point.z, point.x) + TAU) % TAU;
const sweepAngle = (data: GauntletState, now: number): number => data.phase === 'ready' ? 0 : TAU * Math.max(0, Math.min(1, (now - data.deadline + duration(data.turn)) / duration(data.turn)));
const crossingTime = (data: GauntletState, point: ArenaPoint): number => data.deadline - duration(data.turn) + polarAngle(point) / TAU * duration(data.turn);
const protectedAt = (data: GauntletState, id: string, now: number): boolean => {
    const choice = data.choices[id];
    return !!choice && choice.dodge === (data.height === 'low' ? 'jump' : 'duck') && now >= choice.at + 100 && now <= choice.at + POSE_MS - 100;
};
const pathDistance = (from: ArenaPoint, to: ArenaPoint, obstacle: ArenaPoint): number => {
    const dx = to.x - from.x, dz = to.z - from.z;
    const t = Math.max(0, Math.min(1, ((obstacle.x - from.x) * dx + (obstacle.z - from.z) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(from.x + t * dx - obstacle.x, from.z + t * dz - obstacle.z);
};

function GauntletView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round), index = data.teams.findIndex((team) => team.players.includes(playerId));
    const [now, setNow] = useState(() => Date.now()), [error, setError] = useState('');
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 50);
        return () => { clearInterval(timer); };
    }, []);
    if (index < 0) return <p>This contest is underway. You can play in the next game.</p>;
    const team = data.teams[index]!, other = data.teams[1 - index]!, hostNow = now - hostClockOffset;
    const active = !data.finished && team.alive.includes(playerId) && hostNow < data.deadline;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const angle = sweepAngle(data, hostNow);
    return <section className="gauntlet-game">
        <p>Use the 2-second preparation to move into position with arrows or ground taps. Then jump a low rotating bar or duck a high one just before it reaches your penguin. A pose lasts 0.9 seconds, once per sweep; opponents and the center pole block movement.</p>
        <p><strong>Sweep {Math.min(data.turn + 1, MAX_TURNS)} / {MAX_TURNS} · Your team {team.alive.length}/{team.players.length} · Other team {other.alive.length}/{other.players.length}</strong></p>
        <p>Your team: {team.players.map(name).join(', ')} · Other team: {other.players.map(name).join(', ')}</p>
        <PartyArena players={players} label="Garland Gauntlet shared rotating arena" playerId={playerId} size={8}
            onMove={(move) => {
                if (!active) { setError('You cannot move while out or after the clock expires.'); return; }
                if (!Number.isFinite(move.x) || !Number.isFinite(move.z) || Math.hypot(move.x, move.z) > 6) { setError('Stay inside the circular ice arena.'); return; }
                const from = data.positions[playerId]!, distance = Math.hypot(move.x - from.x, move.z - from.z);
                const step = Math.min(distance, 1.4, Math.max(0, hostNow - data.movedAt[playerId]! - 20) * .006);
                if (step < .01) return;
                const to = { x: from.x + (move.x - from.x) / distance * step, z: from.z + (move.z - from.z) / distance * step };
                if (pathDistance(from, to, { x: 0, z: 0 }) < 1.4) { setError('The center pole blocks that path.'); return; }
                if (data.teams.some((item) => item.alive.some((id) => id !== playerId && pathDistance(from, to, data.positions[id]!) < .9))) { setError('Another penguin blocks that path.'); return; }
                const dx = Math.cos(angle), dz = Math.sin(angle), fromSide = from.z * dx - from.x * dz, toSide = to.z * dx - to.x * dz;
                if (data.phase === 'sweep' && to.x * dx + to.z * dz > 0 && (Math.abs(toSide) < .45 || fromSide * toSide < 0) && !protectedAt(data, playerId, hostNow)) { setError(`Use ${data.height === 'low' ? 'jump' : 'duck'} before crossing the garland.`); return; }
                setError(''); send({ turn: data.turn, move: to });
            }}
            actors={data.teams.flatMap((item, t) => item.players.map((id) => {
                const choice = data.choices[id], elapsed = choice ? hostNow - choice.at : POSE_MS;
                const posing = elapsed >= 0 && elapsed < POSE_MS && !data.finished;
                return { id, ...data.positions[id]!, label: name(id), color: item.alive.includes(id) ? t === 0 ? '#ed5969' : '#49b8ed' : '#888888',
                    y: posing ? choice!.dodge === 'duck' ? -.45 : 1.8 * Math.sin(Math.PI * elapsed / POSE_MS) : 0 };
            }))}
            props={[{ id: 'center-pole', kind: 'pole', x: 0, z: 0, height: 2.5, width: 1, depth: 1, color: '#9a6142' }]}
            lines={[{ id: 'rotating-garland', from: { x: 0, z: 0 }, to: { x: Math.cos(angle) * 8, z: Math.sin(angle) * 8 },
                y: data.height === 'high' ? 1.35 : .35, color: '#188846' }]} />
        {error && <p role="alert">{error}</p>}
        {data.finished ? <p role="status">{data.winners.includes(index) ? data.winners.length === 1 ? 'Your team wins!' : 'Both teams tie!' : 'The other team wins!'}</p>
            : !team.alive.includes(playerId) ? <p role="status">The bar caught you. Cheer on your teammates!</p>
                : <><p className="gauntlet-signal" role="status"><strong>{data.phase === 'ready' ? 'Get into position!' : data.height === 'low' ? 'LOW — JUMP' : 'HIGH — DUCK'}</strong> · {Math.max(0, (data.deadline - hostNow) / 1000).toFixed(1)}s</p>
                    <div className="gauntlet-controls">{(['jump', 'duck'] as const).map((dodge) => <button key={dodge} type="button" disabled={!active || data.phase !== 'sweep' || Object.hasOwn(data.choices, playerId)}
                        onClick={() => { setError(''); send({ turn: data.turn, dodge }); }}>{dodge === 'jump' ? 'Jump' : 'Duck'}</button>)}</div>
                    {Object.hasOwn(data.choices, playerId) && <p>Pose used. Keep moving to avoid the sweep.</p>}</>}
        <p>After eight sweeps or a team elimination, the higher surviving fraction wins (fair for uneven teams). Host rejects out-of-bounds, occupied and too-fast moves.</p>
    </section>;
}

export const garlandGauntlet: GamePlugin = {
    id: 'garland-gauntlet', name: 'Garland Gauntlet', mode: 'Teams', previewPlayerCount: 4,
    createRound: (ids, sides) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Garland Gauntlet needs 2 to 12 different players.');
        const order = shufflePlayers(ids), now = Date.now();
        const teams = [0, 1].map((index) => {
            const players = sides?.[index] ?? order.filter((_, i) => i % 2 === index);
            return { players, alive: [...players] };
        });
        return { id: crypto.randomUUID(), gameId: 'garland-gauntlet', data: {
            teams, positions: Object.fromEntries(order.map((id, i) => {
                const angle = Math.PI / 3 + i / (order.length - 1) * Math.PI * 4 / 3;
                return [id, { x: Math.cos(angle) * 4.5, z: Math.sin(angle) * 4.5 }];
            })), movedAt: Object.fromEntries(order.map((id) => [id, now - 500])),
            turn: 0, phase: 'ready', height: randomHeight(), choices: {}, checked: [], angle: 0, deadline: now + READY_MS, finished: false, winners: []
        } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round), now = Date.now();
        if (data.finished || now >= data.deadline || !data.teams.some((team) => team.alive.includes(playerId))
            || typeof action !== 'object' || action === null || !('turn' in action) || action.turn !== data.turn) return null;
        if ('move' in action) {
            const point = action.move;
            if (!point || typeof point !== 'object' || !('x' in point) || !('z' in point)
                || typeof point.x !== 'number' || typeof point.z !== 'number' || !Number.isFinite(point.x) || !Number.isFinite(point.z)
                || Math.hypot(point.x, point.z) > 6 || Math.hypot(point.x, point.z) < 1.4) return null;
            const target = { x: point.x, z: point.z };
            const from = data.positions[playerId]!, distance = Math.hypot(point.x - from.x, point.z - from.z);
            if (distance < .01 || distance > Math.min(1.5, Math.max(0, now - data.movedAt[playerId]!) * .006)
                || pathDistance(from, { x: point.x, z: point.z }, { x: 0, z: 0 }) < 1.4
                || data.teams.some((team) => team.alive.some((id) => id !== playerId && pathDistance(from, target, data.positions[id]!) < .9))) return null;
            const angle = sweepAngle(data, now), dx = Math.cos(angle), dz = Math.sin(angle);
            const fromSide = from.z * dx - from.x * dz, toSide = point.z * dx - point.x * dz;
            if (data.phase === 'sweep' && (point.x * dx + point.z * dz > 0 && (Math.abs(toSide) < .45 || fromSide * toSide < 0)) && !protectedAt(data, playerId, now)) return null;
            return { round: { ...round, data: { ...data, positions: { ...data.positions, [playerId]: { x: point.x, z: point.z } }, movedAt: { ...data.movedAt, [playerId]: now } } }, points: 0 };
        }
        if (data.phase !== 'sweep' || Object.hasOwn(data.choices, playerId) || !('dodge' in action) || (action.dodge !== 'duck' && action.dodge !== 'jump')) return null;
        return { round: { ...round, data: { ...data, choices: { ...data.choices, [playerId]: { dodge: action.dodge, at: now } } } }, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished) return null;
        if (data.phase === 'ready') {
            if (now < data.deadline) return null;
            return { round: { ...round, data: { ...data, phase: 'sweep', angle: 0, deadline: now + duration(data.turn) } } };
        }
        const angle = sweepAngle(data, now);
        if (angle <= data.angle && now < data.deadline) return null;
        const crossed = data.teams.flatMap((team) => team.alive.filter((id) => !data.checked.includes(id) && polarAngle(data.positions[id]!) <= angle));
        const teams = data.teams.map((team) => ({ ...team, alive: team.alive.filter((id) => !crossed.includes(id) || protectedAt(data, id, crossingTime(data, data.positions[id]!))) }));
        if (now < data.deadline) return { round: { ...round, data: { ...data, teams, checked: [...data.checked, ...crossed], angle } } };
        const finished = teams.some((team) => team.alive.length === 0) || data.turn + 1 >= MAX_TURNS;
        const a = teams[0]!, b = teams[1]!, difference = a.alive.length * b.players.length - b.alive.length * a.players.length;
        const winners = finished ? difference === 0 ? [0, 1] : [difference > 0 ? 0 : 1] : [];
        const awards = finished ? Object.fromEntries(winners.flatMap((index) => teams[index]!.players.map((id) => [id, winners.length === 1 ? 5 : 2]))) : undefined;
        const placements = finished ? rankCompetitors(teams.map((team) => ({ players: team.players, value: team.alive.length / team.players.length }))) : undefined;
        return { round: { ...round, data: { ...data, teams, turn: data.turn + 1, phase: 'ready', height: randomHeight(), choices: {}, checked: [], angle: 0,
            deadline: now + READY_MS, finished, winners } }, ...(awards ? { awards, placements } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = state(round), now = Date.now();
        if (data.finished || data.phase !== 'sweep' || now >= data.deadline || !data.teams.some((team) => team.alive.includes(id)) || Object.hasOwn(data.choices, id)) return null;
        const remaining = crossingTime(data, data.positions[id]!) - now;
        return remaining >= 150 && remaining <= 650 ? { turn: data.turn, dodge: data.height === 'low' ? 'jump' : 'duck' } : null;
    },
    PlayerView: GauntletView
};
