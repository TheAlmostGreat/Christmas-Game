import { useEffect, useState } from 'react';
import { PartyArena, type ArenaPoint } from './PartyArena';
import { shufflePlayers } from './partyArt';
import { rankCompetitors } from './scoring';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/penguin-parade.css';

interface Racer extends ArenaPoint { distance: number; hits: number; movedAt: number; jumpAt: number | null }
interface ParadeState {
    order: string[];
    racers: Record<string, Racer>;
    penguins: number[];
    bumped: string[];
    penguinZ: number;
    turn: number;
    deadline: number;
    finished: boolean;
    winners: string[];
}

const FINISH = 12, MAX_TURNS = 24, AIR_MS = 900;
const lanes = [-4, -2, 0, 2, 4];
const state = (round: Round): ParadeState => round.data as ParadeState;
const duration = (turn: number): number => Math.max(2_400, 4_000 - turn * 100);
const penguins = (): number[] => [...lanes].sort(() => Math.random() - .5).slice(0, 2 + Math.floor(Math.random() * 2));
const penguinZ = (data: ParadeState, now: number): number => -7 + 14 * Math.max(0, Math.min(1, (now - data.deadline + duration(data.turn)) / duration(data.turn)));
const airborne = (racer: Racer, now: number): boolean => racer.jumpAt !== null && now >= racer.jumpAt + 100 && now <= racer.jumpAt + AIR_MS - 100;
const pathDistance = (from: ArenaPoint, to: ArenaPoint, obstacle: ArenaPoint): number => {
    const dx = to.x - from.x, dz = to.z - from.z;
    const t = Math.max(0, Math.min(1, ((obstacle.x - from.x) * dx + (obstacle.z - from.z) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(from.x + t * dx - obstacle.x, from.z + t * dz - obstacle.z);
};

function ParadeView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round), me = data.racers[playerId];
    const [now, setNow] = useState(() => Date.now()), [error, setError] = useState('');
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 50);
        return () => { clearInterval(timer); };
    }, []);
    if (!me) return <p>This contest is underway. You can play in the next game.</p>;
    const hostNow = now - hostClockOffset, active = !data.finished && hostNow < data.deadline;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const standings = [...data.order].sort((a, b) => data.racers[b]!.distance - data.racers[a]!.distance);
    return <section className="parade-game">
        <p>Race your penguin to the gold finish line! Use arrows or ground taps to run forward and weave between the shared penguin parade. Rivals block your path. Jump over penguins for 0.9 seconds, once per wave; a bump pushes you back.</p>
        <p><strong>Wave {Math.min(data.turn + 1, MAX_TURNS)} / {MAX_TURNS} · Progress {me.distance.toFixed(1)}/{FINISH} · {Math.max(0, (data.deadline - hostNow) / 1000).toFixed(1)}s</strong></p>
        <PartyArena players={players} label="Penguin Parade multiplayer ice race" playerId={playerId} size={7}
            onMove={(move) => {
                if (!active) { setError('The race clock has expired. Wait for the next wave.'); return; }
                if (!Number.isFinite(move.x) || !Number.isFinite(move.z) || Math.abs(move.x) > 6 || move.z < -6 || move.z > 6) { setError('Stay between the start and finish lines, inside the ice.'); return; }
                const distance = Math.hypot(move.x - me.x, move.z - me.z);
                const step = Math.min(distance, 1.1, Math.max(0, hostNow - me.movedAt - 20) * .004);
                if (step < .01) return;
                const to = { x: me.x + (move.x - me.x) / distance * step, z: me.z + (move.z - me.z) / distance * step };
                if (data.order.some((id) => id !== playerId && pathDistance(me, to, data.racers[id]!) < .9)) { setError('Another racer blocks that path. Weave around them.'); return; }
                setError(''); send({ turn: data.turn, move: to });
            }}
            actors={data.order.map((id, i) => {
                const racer = data.racers[id]!;
                return { id, x: racer.x, z: racer.z, label: name(id), color: ['#ef5b73', '#49b8ed', '#ffc857', '#9b79ec'][i % 4]!,
                    y: racer.jumpAt !== null && !data.finished ? 1.8 * Math.sin(Math.PI * Math.max(0, Math.min(1, (hostNow - racer.jumpAt) / AIR_MS))) : 0 };
            })}
            props={data.penguins.map((x, i) => ({ id: `parading-penguin-${i}`, kind: 'penguin', x, z: penguinZ(data, hostNow), color: '#203c51' }))}
            lines={[{ id: 'finish-line', from: { x: -6, z: -6 }, to: { x: 6, z: -6 }, y: .05, color: '#ffc857' },
                { id: 'starting-line', from: { x: -6, z: 6 }, to: { x: 6, z: 6 }, y: .05, color: '#ffffff' }]} />
        {error && <p role="alert">{error}</p>}
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'You tie for first!' : `${data.winners.map(name).join(', ')} wins.`}</p>
            : <div className="parade-controls"><button type="button" disabled={!active || me.jumpAt !== null}
                onClick={() => { setError(''); send({ turn: data.turn, jump: true }); }}>Jump</button></div>}
        <h4>Standings</h4>
        <ol>{standings.map((id) => <li key={id}>{name(id)}{id === playerId ? ' (you)' : ''}: {data.racers[id]!.distance.toFixed(1)}/{FINISH}, {data.racers[id]!.hits} bumps</li>)}</ol>
        <p>First to the finish wins. After 24 waves, furthest racers win. The host rejects teleports, moves outside the ice, and paths through opponents.</p>
    </section>;
}

export const penguinParade: GamePlugin = {
    id: 'penguin-parade', name: 'Penguin Parade', previewPlayerCount: 6,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Penguin Parade needs 2 to 12 different players.');
        const order = shufflePlayers(ids), now = Date.now();
        return { id: crypto.randomUUID(), gameId: 'penguin-parade', data: {
            order, racers: Object.fromEntries(order.map((id, i) => [id, { x: i - (ids.length - 1) / 2, z: 6, distance: 0, hits: 0, movedAt: now, jumpAt: null }])),
            bumped: [], penguins: penguins(), penguinZ: -7, turn: 0, deadline: now + duration(0), finished: false, winners: []
        } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round), now = Date.now(), racer = Object.hasOwn(data.racers, playerId) ? data.racers[playerId] : undefined;
        if (data.finished || now >= data.deadline || !racer || typeof action !== 'object' || action === null
            || !('turn' in action) || action.turn !== data.turn) return null;
        if ('move' in action) {
            const point = action.move;
            if (!point || typeof point !== 'object' || !('x' in point) || !('z' in point) || typeof point.x !== 'number' || typeof point.z !== 'number'
                || !Number.isFinite(point.x) || !Number.isFinite(point.z) || Math.abs(point.x) > 6 || point.z < -6 || point.z > 6) return null;
            const target = { x: point.x, z: point.z };
            const distance = Math.hypot(point.x - racer.x, point.z - racer.z);
            if (distance < .01 || distance > Math.min(1.2, Math.max(0, now - racer.movedAt) * .004)
                || data.order.some((id) => id !== playerId && pathDistance(racer, target, data.racers[id]!) < .9)) return null;
            const z = penguinZ(data, now);
            const hit = !data.bumped.includes(playerId) && !airborne(racer, now) && data.penguins.some((x) =>
                Math.abs(target.x - x) < .9 && (Math.abs(target.z - z) < .7 || (racer.z - z) * (target.z - z) < 0));
            const nextZ = hit ? Math.min(6, point.z + 1.2) : point.z;
            return { round: { ...round, data: { ...data, bumped: hit ? [...data.bumped, playerId] : data.bumped,
                racers: { ...data.racers, [playerId]: { ...racer, x: point.x, z: nextZ, distance: 6 - nextZ, hits: racer.hits + (hit ? 1 : 0), movedAt: now } } } }, points: 0 };
        }
        if (!('jump' in action) || action.jump !== true || racer.jumpAt !== null) return null;
        return { round: { ...round, data: { ...data, racers: { ...data.racers, [playerId]: { ...racer, jumpAt: now } } } }, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished) return null;
        const z = penguinZ(data, now);
        if (z <= data.penguinZ && now < data.deadline && !data.order.some((id) => data.racers[id]!.distance >= FINISH)) return null;
        const bumped = [...data.bumped];
        const racers = Object.fromEntries(data.order.map((id) => {
            const racer = data.racers[id]!;
            const crossing = data.deadline - duration(data.turn) + (racer.z + 7) / 14 * duration(data.turn);
            const hit = !bumped.includes(id) && racer.z >= data.penguinZ && racer.z <= z && !airborne(racer, crossing)
                && data.penguins.some((x) => Math.abs(racer.x - x) < .9);
            if (!hit) return [id, racer];
            bumped.push(id);
            const nextZ = Math.min(6, racer.z + 1.2);
            return [id, { ...racer, z: nextZ, distance: 6 - nextZ, hits: racer.hits + 1 }];
        }));
        const best = Math.max(...data.order.map((id) => racers[id]!.distance));
        const finished = best >= FINISH || (now >= data.deadline && data.turn + 1 >= MAX_TURNS);
        const winners = finished ? data.order.filter((id) => racers[id]!.distance === best) : [];
        const awards = finished ? Object.fromEntries(winners.map((id) => [id, winners.length === 1 ? 5 : 2])) : undefined;
        const placements = finished ? rankCompetitors(data.order.map((id) => ({ players: [id], value: racers[id]!.distance }))) : undefined;
        const nextWave = !finished && now >= data.deadline;
        return { round: { ...round, data: { ...data, racers: nextWave ? Object.fromEntries(data.order.map((id) => [id, { ...racers[id]!, jumpAt: null }])) : racers,
            bumped: nextWave ? [] : bumped, penguins: nextWave ? penguins() : data.penguins, penguinZ: nextWave ? -7 : z,
            turn: nextWave ? data.turn + 1 : data.turn, deadline: nextWave ? now + duration(data.turn + 1) : data.deadline, finished, winners } }, ...(awards ? { awards, placements } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = state(round), racer = data.racers[id], now = Date.now();
        if (data.finished || now >= data.deadline || !racer) return null;
        const z = penguinZ(data, now), remaining = data.deadline - duration(data.turn) + (racer.z + 7) / 14 * duration(data.turn) - now;
        if (racer.jumpAt === null && data.penguins.some((x) => Math.abs(x - racer.x) < .9) && remaining >= 150 && remaining <= 650) return { turn: data.turn, jump: true };
        if (now - racer.movedAt < 250 || racer.z <= -6) return null;
        const point = { x: racer.x, z: Math.max(-6, racer.z - Math.min(.9, (now - racer.movedAt) * .004)) };
        if (data.order.some((other) => other !== id && pathDistance(racer, point, data.racers[other]!) < .9)
            || (Math.abs(point.z - z) < 1 && racer.jumpAt === null)) return null;
        return { turn: data.turn, move: point };
    },
    PlayerView: ParadeView
};
