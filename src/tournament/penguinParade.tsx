import { useEffect, useState } from 'react';
import { ArcadeJoystick } from './ArcadeJoystick';
import { useJoystickMotion } from './useJoystickMotion';
import { PartyArena, type ArenaPoint } from './PartyArena';
import { shufflePlayers } from './partyArt';
import { rankCompetitors } from './scoring';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/penguin-parade.css';

interface Racer extends ArenaPoint { hits: number; movedAt: number; safeUntil: number }
interface ParadeState {
    order: string[];
    racers: Record<string, Racer>;
    startsAt: number;
    simulatedAt: number;
    deadline: number;
    finished: boolean;
    winners: string[];
}

const EDGE = 6, RACE_MS = 75_000, SPEED = .004, IMMUNITY_MS = 1_000;
const TRAFFIC_SPAN = 16, PENGUINS_PER_LANE = 3;
const LANES = [
    { z: 3.5, speed: 2.1, phase: 0 },
    { z: 1, speed: -2.6, phase: 1.3 },
    { z: -1.5, speed: 2.9, phase: 2.7 },
    { z: -4, speed: -2.3, phase: 4.1 }
];
const state = (round: Round): ParadeState => round.data as ParadeState;
const wrap = (n: number): number => ((n % TRAFFIC_SPAN) + TRAFFIC_SPAN) % TRAFFIC_SPAN;
const penguinX = (lane: typeof LANES[number], index: number, elapsed: number): number =>
    -TRAFFIC_SPAN / 2 + wrap(lane.phase + index * TRAFFIC_SPAN / PENGUINS_PER_LANE + lane.speed * elapsed / 1000);
const progress = (racer: Racer): number => EDGE - racer.z;

// Find the first time a continuously moving penguin reaches a stationary racer, including wraps.
function nextTrafficHit(racer: Racer, startsAt: number, from: number, to: number): number | undefined {
    let first: number | undefined;
    for (const lane of LANES) {
        if (Math.abs(racer.z - lane.z) >= .7) continue;
        for (let i = 0; i < PENGUINS_PER_LANE; i++) {
            const base = lane.phase + i * TRAFFIC_SPAN / PENGUINS_PER_LANE;
            const position = (time: number): number => base + lane.speed * (time - startsAt) / 1000;
            const a = position(from), b = position(to), center = racer.x + TRAFFIC_SPAN / 2;
            const low = Math.min(a, b), high = Math.max(a, b);
            const k = lane.speed > 0
                ? Math.ceil((low - center - .75) / TRAFFIC_SPAN)
                : Math.floor((high - center + .75) / TRAFFIC_SPAN);
            const left = center + k * TRAFFIC_SPAN - .75, right = left + 1.5;
            if (left > high || right < low) continue;
            const contact = lane.speed > 0 ? Math.max(a, left) : Math.min(a, right);
            const time = startsAt + (contact - base) / lane.speed * 1000;
            if (time >= from - .001 && time <= to + .001 && (first === undefined || time < first)) first = time;
        }
    }
    return first;
}

function bump(racer: Racer, at: number): Racer {
    return { ...racer, z: Math.min(EDGE, racer.z + 1.2), hits: racer.hits + 1, safeUntil: at + IMMUNITY_MS, movedAt: at };
}

function advance(data: ParadeState, now: number): ParadeState {
    const to = Math.max(data.simulatedAt, Math.min(now, data.deadline));
    const racers = Object.fromEntries(data.order.map((id) => {
        let racer = data.racers[id]!;
        let from = Math.max(data.simulatedAt, racer.safeUntil);
        while (from <= to) {
            const hit = nextTrafficHit(racer, data.startsAt, from, to);
            if (hit === undefined) break;
            racer = bump(racer, hit);
            from = racer.safeUntil;
        }
        return [id, racer];
    }));
    return { ...data, racers, simulatedAt: to };
}

function pathHitsTraffic(from: ArenaPoint, to: ArenaPoint, data: ParadeState, now: number): boolean {
    const dx = (to.x - from.x) / .75, dz = (to.z - from.z) / .7;
    const length = dx * dx + dz * dz;
    return LANES.some((lane) => Array.from({ length: PENGUINS_PER_LANE }, (_, i) => {
        const x = (penguinX(lane, i, now - data.startsAt) - from.x) / .75, z = (lane.z - from.z) / .7;
        const t = length ? Math.max(0, Math.min(1, (x * dx + z * dz) / length)) : 0;
        return Math.hypot(x - t * dx, z - t * dz) < 1;
    }).some(Boolean));
}

function finish(data: ParadeState): { data: ParadeState; awards: Record<string, number>; placements: ReturnType<typeof rankCompetitors> } {
    const best = Math.max(...data.order.map((id) => progress(data.racers[id]!)));
    const winners = data.order.filter((id) => progress(data.racers[id]!) === best);
    return { data: { ...data, finished: true, winners },
        awards: Object.fromEntries(winners.map((id) => [id, winners.length === 1 ? 5 : 2])),
        placements: rankCompetitors(data.order.map((id) => ({ players: [id], value: progress(data.racers[id]!) }))) };
}

function ParadeView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round), me = data.racers[playerId];
    const [now, setNow] = useState(() => Date.now()), [reducedMotion, setReducedMotion] = useState(false);
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 50);
        return () => { clearInterval(timer); };
    }, []);
    useEffect(() => {
        const media = window.matchMedia('(prefers-reduced-motion: reduce)');
        const update = (): void => { setReducedMotion(media.matches); };
        update();
        media.addEventListener('change', update);
        return () => { media.removeEventListener('change', update); };
    }, []);
    const joystick = useJoystickMotion(({ x, y }) => {
        if (!me || data.finished || Date.now() - hostClockOffset >= data.deadline) return;
        const hostTime = Math.min(Date.now() - hostClockOffset, data.deadline);
        const distance = Math.min(1.1, Math.max(0, hostTime - me.movedAt - 25) * SPEED);
        const target = { x: Math.max(-EDGE, Math.min(EDGE, me.x + x * distance)), z: Math.max(-EDGE, Math.min(EDGE, me.z + y * distance)) };
        if (Math.hypot(target.x - me.x, target.z - me.z) >= .01) send({ move: target });
    }, !!me && !data.finished && now - hostClockOffset < data.deadline);
    if (!me) return <p>This contest is underway. You can play in the next game.</p>;
    const hostNow = Math.min(now - hostClockOffset, data.deadline), active = !data.finished && hostNow < data.deadline;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const standings = [...data.order].sort((a, b) => progress(data.racers[b]!) - progress(data.racers[a]!));
    const move = (point: ArenaPoint): void => {
        if (!active) return;
        const x = Math.max(-EDGE, Math.min(EDGE, point.x)), z = Math.max(-EDGE, Math.min(EDGE, point.z));
        const distance = Math.hypot(x - me.x, z - me.z);
        const step = Math.min(distance, 1.1, Math.max(0, hostNow - me.movedAt - 25) * SPEED);
        if (step < .01) return;
        send({ move: { x: me.x + (x - me.x) * step / distance, z: me.z + (z - me.z) * step / distance } });
    };
    return <section className="parade-game">
        <p>Cross the ice while penguins march across each lane! Dodge the traffic and reach the gold finish line first. Bumps push you back.</p>
        <p><strong>Progress {progress(me).toFixed(1)}/12 · {Math.max(0, Math.ceil((data.deadline - hostNow) / 1000))}s · {me.hits} bumps</strong></p>
        <PartyArena players={players} label="Penguin Parade 3D crossing" playerId={playerId} size={7}
            onMove={active ? move : undefined}
            actors={data.order.map((id, i) => ({ id, x: data.racers[id]!.x, z: data.racers[id]!.z, label: name(id), color: ['#ef5b73', '#49b8ed', '#ffc857', '#9b79ec'][i % 4]! }))}
            props={LANES.flatMap((lane, laneIndex) => Array.from({ length: PENGUINS_PER_LANE }, (_, i) => ({
                id: `penguin-${laneIndex}-${i}`, kind: 'penguin' as const, x: penguinX(lane, i, hostNow - data.startsAt), z: lane.z,
                y: reducedMotion ? 0 : .07 * (1 + Math.sin((hostNow - data.startsAt) / 140 + i * 2)), color: '#203c51'
            })))}
            lines={[...LANES.map((lane, i) => ({ id: `lane-${i}`, from: { x: -7, z: lane.z }, to: { x: 7, z: lane.z }, y: .03, color: '#8fd3e8', width: .06 })),
                { id: 'finish', from: { x: -6, z: -6 }, to: { x: 6, z: -6 }, y: .05, color: '#ffc857' },
                { id: 'start', from: { x: -6, z: 6 }, to: { x: 6, z: 6 }, y: .05, color: '#ffffff' }]} />
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'You tie for first!' : `${data.winners.map(name).join(', ')} wins.`}</p>
            : <div className="parade-controls"><ArcadeJoystick onChange={joystick} label="Crossing joystick" /></div>}
        <h4>Standings</h4>
        <ol>{standings.map((id) => <li key={id}>{name(id)}{id === playerId ? ' (you)' : ''}: {progress(data.racers[id]!).toFixed(1)}/12, {data.racers[id]!.hits} bumps</li>)}</ol>
        <p>First to the finish wins. If time runs out, the furthest across wins.</p>
    </section>;
}

export const penguinParade: GamePlugin = {
    instructions: 'Use the joystick or arena arrow keys to cross the ice and dodge the marching penguins. Reach the gold finish first, or get furthest before time runs out.',
    id: 'penguin-parade', name: 'Penguin Parade', previewPlayerCount: 6,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Penguin Parade needs 2 to 12 different players.');
        const order = shufflePlayers(ids), now = Date.now();
        return { id: crypto.randomUUID(), gameId: 'penguin-parade', data: {
            order, racers: Object.fromEntries(order.map((id, i) => [id, { x: i - (ids.length - 1) / 2, z: EDGE, hits: 0, movedAt: now, safeUntil: now }])),
            startsAt: now, simulatedAt: now, deadline: now + RACE_MS, finished: false, winners: []
        } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const initial = state(round), now = Date.now();
        if (initial.finished || now >= initial.deadline || !Object.hasOwn(initial.racers, playerId)
            || typeof action !== 'object' || action === null || !('move' in action)) return null;
        const point = action.move;
        if (!point || typeof point !== 'object' || !('x' in point) || !('z' in point) || typeof point.x !== 'number' || typeof point.z !== 'number'
            || !Number.isFinite(point.x) || !Number.isFinite(point.z) || Math.abs(point.x) > EDGE || Math.abs(point.z) > EDGE) return null;
        const data = advance(initial, now), racer = data.racers[playerId]!;
        if (racer.hits !== initial.racers[playerId]!.hits) return { round: { ...round, data }, points: 0 };
        const distance = Math.hypot(point.x - racer.x, point.z - racer.z);
        if (distance < .01 || distance > Math.min(1.2, Math.max(0, now - racer.movedAt) * SPEED)) return null;
        const target = { x: point.x, z: point.z };
        const hit = now >= racer.safeUntil && pathHitsTraffic(racer, target, data, now);
        const nextRacer = { ...racer, ...target, movedAt: now };
        const next = { ...data, racers: { ...data.racers, [playerId]: hit ? bump(nextRacer, now) : nextRacer } };
        if (next.racers[playerId]!.z <= -EDGE) {
            const result = finish(next);
            return { round: { ...round, data: result.data }, points: 0, awards: result.awards, placements: result.placements };
        }
        return { round: { ...round, data: next }, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished || now <= data.simulatedAt) return null;
        const next = advance(data, now);
        if (now >= data.deadline || data.order.some((id) => next.racers[id]!.z <= -EDGE)) {
            const result = finish(next);
            return { round: { ...round, data: result.data }, awards: result.awards, placements: result.placements };
        }
        return { round: { ...round, data: next } };
    },
    previewBotAction: (round, id) => {
        const data = state(round), racer = data.racers[id], now = Date.now();
        if (data.finished || now >= data.deadline || !racer || now - racer.movedAt < 250) return null;
        const step = Math.min(.85, (now - racer.movedAt) * SPEED);
        const forward = { x: racer.x, z: Math.max(-EDGE, racer.z - step) };
        if (now < racer.safeUntil || !pathHitsTraffic(racer, forward, data, now)) return { move: forward };
        const direction = racer.x > 3 ? -1 : racer.x < -3 ? 1 : (id.charCodeAt(id.length - 1) % 2 ? 1 : -1);
        const sideways = { x: Math.max(-EDGE, Math.min(EDGE, racer.x + direction * step)), z: racer.z };
        return !pathHitsTraffic(racer, sideways, data, now) ? { move: sideways } : null;
    },
    PlayerView: ParadeView
};
