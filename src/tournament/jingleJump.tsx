import { useEffect, useState } from 'react';
import { PartyArena, type ArenaPoint } from './PartyArena';
import { rankCompetitors } from './scoring';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/jingle-jump.css';

interface JumpState {
    order: string[];
    alive: string[];
    contenders: string[];
    positions: Record<string, ArenaPoint>;
    movedAt: Record<string, number>;
    jumped: string[];
    jumps: Record<string, number>;
    checked: string[];
    sweepZ: number;
    turn: number;
    phase: 'ready' | 'jump' | 'finished';
    deadline: number;
    winners: string[];
    eliminated: Record<string, number>;
}

const READY_MS = 2_000, JUMP_MS = 3_000, AIR_MS = 900, MAX_TURNS = 8;
const state = (round: Round): JumpState => round.data as JumpState;
const ropeZ = (data: JumpState, now: number): number => -7 + 14 * Math.max(0, Math.min(1, (now - data.deadline + JUMP_MS) / JUMP_MS));
const crossingTime = (data: JumpState, z: number): number => data.deadline - JUMP_MS + (z + 7) / 14 * JUMP_MS;
const airborne = (data: JumpState, id: string, now: number): boolean =>
    Object.hasOwn(data.jumps, id) && now >= data.jumps[id]! + 100 && now <= data.jumps[id]! + AIR_MS - 100;
const pathDistance = (from: ArenaPoint, to: ArenaPoint, obstacle: ArenaPoint): number => {
    const dx = to.x - from.x, dz = to.z - from.z;
    const t = Math.max(0, Math.min(1, ((obstacle.x - from.x) * dx + (obstacle.z - from.z) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(from.x + t * dx - obstacle.x, from.z + t * dz - obstacle.z);
};

function JumpView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const [now, setNow] = useState(() => Date.now()), [error, setError] = useState('');
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 50);
        return () => { clearInterval(timer); };
    }, []);
    if (!data.order.includes(playerId)) return <p>This contest is underway. You can play in the next game.</p>;
    const hostNow = now - hostClockOffset, alive = data.alive.includes(playerId);
    const canJump = data.phase === 'jump' && alive && !data.jumped.includes(playerId) && hostNow < data.deadline;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const move = (point: ArenaPoint): void => {
        if (!alive || data.phase === 'finished' || hostNow >= data.deadline) { setError('You cannot move while out or after the clock expires.'); return; }
        if (!Number.isFinite(point.x) || !Number.isFinite(point.z) || Math.abs(point.x) > 6 || Math.abs(point.z) > 6) { setError('Stay inside the ice arena.'); return; }
        const from = data.positions[playerId]!, distance = Math.hypot(point.x - from.x, point.z - from.z);
        const step = Math.min(distance, 1.4, Math.max(0, hostNow - data.movedAt[playerId]! - 20) * .006);
        if (step < .01) return;
        const to = { x: from.x + (point.x - from.x) / distance * step, z: from.z + (point.z - from.z) / distance * step };
        if (data.alive.some((id) => id !== playerId && pathDistance(from, to, data.positions[id]!) < .9)) { setError('Another penguin blocks that path. Move around them.'); return; }
        if (data.phase === 'jump' && !airborne(data, playerId, hostNow)) {
            const z = ropeZ(data, hostNow);
            if (Math.abs(to.z - z) < .5 || (from.z - z) * (to.z - z) < 0) { setError('Jump before crossing the garland.'); return; }
        }
        setError('');
        send({ turn: data.turn, move: to });
    };
    return <section className="jingle-game">
        <p>Move your penguin on the ice with arrows or ground taps. The garland sweeps across everyone: jump just before it reaches your feet. Rivals block your path; each jump lasts 0.9 seconds and you get one per swing.</p>
        <p><strong>Swing {Math.min(data.turn + 1, MAX_TURNS)} / {MAX_TURNS} · {data.alive.length} still in · {Math.max(0, (data.deadline - hostNow) / 1000).toFixed(1)}s</strong></p>
        <PartyArena players={players} label="Jingle Jump multiplayer ice arena" playerId={playerId} size={7} walking onMove={move}
            actors={data.order.map((id, i) => ({ id, ...data.positions[id]!, label: name(id),
                color: data.alive.includes(id) ? ['#f25469', '#49b8ed', '#ffc857', '#9b79ec'][i % 4]! : '#888888',
                y: data.phase === 'jump' && Object.hasOwn(data.jumps, id) ? Math.max(0, 1.8 * Math.sin(Math.PI * Math.max(0, Math.min(1, (hostNow - data.jumps[id]!) / AIR_MS)))) : 0 }))}
            props={[{ id: 'left-post', kind: 'pole', x: -7, z: 0, height: 2, color: '#b24b44' }, { id: 'right-post', kind: 'pole', x: 7, z: 0, height: 2, color: '#b24b44' }]}
            lines={[{ id: 'shared-garland', from: { x: -7, z: data.phase === 'jump' ? ropeZ(data, hostNow) : -7 },
                to: { x: 7, z: data.phase === 'jump' ? ropeZ(data, hostNow) : -7 }, y: .35, color: '#1b854b' }]} />
        {error && <p role="alert">{error}</p>}
        {data.phase === 'finished' ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'You tie for first!' : `${data.winners.map(name).join(', ')} wins.`}</p>
            : !alive ? <p role="status">The garland caught you. Watch the other penguins!</p>
                : <><p className="jingle-signal" role="status">{data.phase === 'ready' ? 'Get into position!' : data.jumped.includes(playerId) ? 'Jump used — keep moving!' : 'Jump when the garland reaches you!'}</p>
                    <button type="button" disabled={!canJump} onClick={() => { setError(''); send({ turn: data.turn, jump: true }); }}>Jump</button></>}
        <p>The last survivor wins. Eight-swing survivors or simultaneous final misses tie. Moves outside the ice, through rivals, or too far too fast are rejected by the host.</p>
    </section>;
}

export const jingleJump: GamePlugin = {
    id: 'jingle-jump', name: 'Jingle Jump', previewPlayerCount: 4,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Jingle Jump needs 2 to 12 different players.');
        const now = Date.now();
        return { id: crypto.randomUUID(), gameId: 'jingle-jump', data: {
            order: [...ids], alive: [...ids], contenders: [...ids],
            positions: Object.fromEntries(ids.map((id, i) => [id, { x: (i % 4 - 1.5) * 2.5, z: (Math.floor(i / 4) - 1) * 2.5 }])),
            movedAt: Object.fromEntries(ids.map((id) => [id, now - 500])), jumped: [], jumps: {}, checked: [], sweepZ: -7,
            turn: 0, phase: 'ready', deadline: now + READY_MS, winners: [], eliminated: {}
        } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round), now = Date.now();
        if (data.phase === 'finished' || now >= data.deadline || !data.alive.includes(playerId)
            || typeof action !== 'object' || action === null || !('turn' in action) || action.turn !== data.turn) return null;
        if ('move' in action) {
            const point = action.move;
            if (!point || typeof point !== 'object' || !('x' in point) || !('z' in point)
                || typeof point.x !== 'number' || typeof point.z !== 'number' || !Number.isFinite(point.x) || !Number.isFinite(point.z)
                || Math.abs(point.x) > 6 || Math.abs(point.z) > 6) return null;
            const target = { x: point.x, z: point.z };
            const from = data.positions[playerId]!, distance = Math.hypot(point.x - from.x, point.z - from.z);
            if (distance < .01 || distance > Math.min(1.5, Math.max(0, now - data.movedAt[playerId]!) * .006)
                || data.alive.some((id) => id !== playerId && pathDistance(from, target, data.positions[id]!) < .9)) return null;
            if (data.phase === 'jump' && !airborne(data, playerId, now)) {
                const z = ropeZ(data, now);
                if (Math.abs(point.z - z) < .5 || (from.z - z) * (point.z - z) < 0) return null;
            }
            return { round: { ...round, data: { ...data, positions: { ...data.positions, [playerId]: { x: point.x, z: point.z } }, movedAt: { ...data.movedAt, [playerId]: now } } }, points: 0 };
        }
        if (!('jump' in action) || action.jump !== true || data.phase !== 'jump' || data.jumped.includes(playerId)) return null;
        return { round: { ...round, data: { ...data, jumped: [...data.jumped, playerId], jumps: { ...data.jumps, [playerId]: now } } }, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.phase === 'finished') return null;
        if (data.phase === 'ready') {
            if (now < data.deadline) return null;
            return { round: { ...round, data: { ...data, phase: 'jump', deadline: now + JUMP_MS, sweepZ: -7, contenders: [...data.alive] } } };
        }
        const z = ropeZ(data, now);
        if (z <= data.sweepZ && now < data.deadline) return null;
        const crossed = data.alive.filter((id) => !data.checked.includes(id) && data.positions[id]!.z <= z);
        const alive = data.alive.filter((id) => !crossed.includes(id) || airborne(data, id, crossingTime(data, data.positions[id]!.z)));
        const eliminated = { ...data.eliminated };
        for (const id of data.alive) if (!alive.includes(id)) eliminated[id] = data.turn;
        if (now < data.deadline) return { round: { ...round, data: { ...data, alive, eliminated, checked: [...data.checked, ...crossed], sweepZ: z } } };
        const finished = alive.length <= 1 || data.turn + 1 >= MAX_TURNS;
        const winners = finished ? alive.length ? alive : data.contenders : [];
        const awards = finished ? Object.fromEntries(winners.map((id) => [id, winners.length === 1 ? 5 : 2])) : undefined;
        const placements = finished ? rankCompetitors(data.order.map((id) => ({ players: [id], value: winners.includes(id) ? data.turn + 1 : eliminated[id] ?? -1 }))) : undefined;
        return { round: { ...round, data: { ...data, alive, eliminated, contenders: alive, jumped: [], jumps: {}, checked: [], sweepZ: -7, turn: data.turn + 1,
            phase: finished ? 'finished' : 'ready', deadline: now + READY_MS, winners } }, ...(awards ? { awards, placements } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = state(round), now = Date.now();
        if (now >= data.deadline || !data.alive.includes(id)) return null;
        if (data.phase === 'ready' && data.movedAt[id]! < data.deadline - READY_MS && now - data.movedAt[id]! >= 100) {
            const from = data.positions[id]!, move = { x: from.x, z: Math.max(-6, Math.min(6, from.z + (data.turn % 2 ? -.5 : .5))) };
            if (Math.abs(move.z - from.z) < .01 || data.alive.some((other) => other !== id && pathDistance(from, move, data.positions[other]!) < .9)) return null;
            return { turn: data.turn, move };
        }
        if (data.phase !== 'jump' || data.jumped.includes(id)) return null;
        const remaining = crossingTime(data, data.positions[id]!.z) - now;
        return remaining >= 150 && remaining <= 650 ? { turn: data.turn, jump: true } : null;
    },
    PlayerView: JumpView
};
