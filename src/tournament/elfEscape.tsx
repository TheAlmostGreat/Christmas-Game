import { useEffect, useRef, useState } from 'react';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import { rankCompetitors } from './scoring';
import PartyArena from './PartyArena';
import { VirtualJoystick } from './VirtualJoystick';
import { createElfMazes, elfCanSee, elfPose, MAZE_COUNTDOWN_MS, MAZE_INPUT_LEASE_MS, MAZE_SAFE_MS, MAZE_SPEED, MAZE_STEP_MS,
    mazeDirections, mazeNeighbour, mazePoint, mazeRoute, moveMazePoint, type ElfMaze, type MazeDirection, type MazePoint } from './elfMaze';
import '../styles/elf-escape.css';

export interface MazeRunner {
    stage: number; cell: number; revision: number; lastMove: number; checkedAt: number;
    safeUntil: number; catches: number; splits: number[]; finishMs: number | null;
    position: MazePoint; input: MazePoint; inputUntil: number;
    disguised: boolean; guards: ({ position: MazePoint; facing: number } | null)[];
}
export interface ElfEscapeState {
    order: string[]; mazes: ElfMaze[]; runners: Record<string, MazeRunner>;
    startsAt: number; finished: boolean; previewBots: string[]; nextBotMove: number;
}
const state = (round: Round): ElfEscapeState => round.data as ElfEscapeState;
export const formatMazeTime = (milliseconds: number): string => `${(Math.round(Math.max(0, milliseconds) / 10) / 100).toFixed(2)}s`;

function create(ids: string[], preview: boolean): Round {
    if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Elf Escape needs 2 to 12 different players.');
    const startsAt = Date.now() + MAZE_COUNTDOWN_MS, mazes = createElfMazes(Math.floor(Math.random() * 4294967296));
    return { id: crypto.randomUUID(), gameId: 'elf-escape', data: {
        order: [...ids], mazes, startsAt, finished: false, previewBots: preview ? ids.slice(1) : [], nextBotMove: startsAt + 650,
        runners: Object.fromEntries(ids.map((id) => [id, { stage: 0, cell: mazes[0]!.start, revision: 0,
            position: mazePoint(mazes[0]!, mazes[0]!.start), input: { x: 0, z: 0 }, inputUntil: startsAt,
            disguised: preview && id !== ids[0], guards: [],
            lastMove: startsAt - MAZE_STEP_MS, checkedAt: startsAt, safeUntil: startsAt + MAZE_SAFE_MS, catches: 0, splits: [], finishMs: null }]))
    } satisfies ElfEscapeState };
}

function guardStep(maze: ElfMaze, runner: MazeRunner, next: MazePoint, from: number, until: number, startsAt: number): { guards: MazeRunner['guards']; caught: boolean } {
    let caught = false;
    const guards = maze.patrols.map((patrol, i) => {
        const previous = runner.guards[i];
        let pose = previous ?? elfPose(maze, patrol, from - startsAt), seenAt = from, seenFrom = runner.position;
        if (!previous) {
            if (runner.disguised) return null;
            const samples = Math.max(1, Math.ceil((until - from) / 10),
                Math.ceil(Math.hypot(next.x - runner.position.x, next.z - runner.position.z) / .04));
            let seen = false;
            for (let sample = 0; sample <= samples; sample++) {
                const fraction = sample / samples, time = from + (until - from) * fraction;
                const point = { x: runner.position.x + (next.x - runner.position.x) * fraction,
                    z: runner.position.z + (next.z - runner.position.z) * fraction };
                const candidate = elfPose(maze, patrol, time - startsAt);
                if (elfCanSee(maze, candidate.position, candidate.facing, point)) {
                    pose = candidate; seenAt = time; seenFrom = point; seen = true; break;
                }
            }
            if (!seen) return null;
        }
        const position = { ...pose.position };
        let facing = pose.facing, remaining = MAZE_SPEED * 1.25 * (until - seenAt) / 1000;
        while (remaining > .00001) {
            const cell = Math.round(position.z) * maze.size + Math.round(position.x);
            const target = Math.round(next.z) * maze.size + Math.round(next.x);
            const route = mazeRoute(maze, cell, target), center = mazePoint(maze, cell);
            let waypoint = route.length > 1 ? mazePoint(maze, route[1]!) : next;
            if (route.length > 1 && ((waypoint.x !== center.x && Math.abs(position.z - center.z) > .01)
                || (waypoint.z !== center.z && Math.abs(position.x - center.x) > .01))) waypoint = center;
            const dx = waypoint.x - position.x, dz = waypoint.z - position.z, distance = Math.hypot(dx, dz);
            if (distance < .00001) break;
            const step = Math.min(remaining, distance);
            position.x += dx / distance * step; position.z += dz / distance * step;
            facing = Math.atan2(dx, dz); remaining -= step;
        }
        const ax = pose.position.x - seenFrom.x, az = pose.position.z - seenFrom.z;
        const bx = position.x - next.x, bz = position.z - next.z, vx = bx - ax, vz = bz - az;
        const length = vx * vx + vz * vz, t = length ? Math.max(0, Math.min(1, -(ax * vx + az * vz) / length)) : 0;
        if (Math.hypot(ax + vx * t, az + vz * t) < .55) caught = true;
        return { position, facing };
    });
    return { guards, caught };
}

function moveRunner(data: ElfEscapeState, runner: MazeRunner, direction: MazeDirection, now: number): MazeRunner | null {
    const maze = data.mazes[runner.stage]!, next = mazeNeighbour(maze, runner.cell, direction);
    if (next === null || maze.walls.includes(next)) return null;
    const guard = now >= runner.safeUntil ? guardStep(maze, runner, mazePoint(maze, next), now, now, data.startsAt) : { guards: runner.guards, caught: false };
    if (guard.caught) {
        return { ...runner, cell: maze.start, catches: runner.catches + 1, revision: runner.revision + 1,
            position: mazePoint(maze, maze.start), input: { x: 0, z: 0 }, inputUntil: now,
            checkedAt: now, lastMove: now, safeUntil: now + MAZE_SAFE_MS, guards: [], disguised: false };
    }
    const moved = { ...runner, guards: guard.guards, cell: next, position: mazePoint(maze, next), revision: runner.revision + 1, lastMove: now, checkedAt: now };
    if (next !== maze.exit) return moved;
    const elapsed = now - data.startsAt, stage = runner.stage + 1;
    return { ...moved, stage, cell: data.mazes[stage]?.start ?? next,
        position: data.mazes[stage] ? mazePoint(data.mazes[stage], data.mazes[stage].start) : moved.position,
        splits: [...runner.splits, elapsed - runner.splits.reduce((sum, time) => sum + time, 0)],
        safeUntil: now + MAZE_SAFE_MS, guards: [], finishMs: stage === 3 ? elapsed : null };
}

function advanceRunner(data: ElfEscapeState, runner: MazeRunner, now: number): MazeRunner {
    if (runner.finishMs !== null || now < data.startsAt || now <= runner.checkedAt) return runner;
    let current = runner;
    while (current.checkedAt < now) {
        if (current.inputUntil <= current.checkedAt && !data.mazes[current.stage]!.patrols.length) return { ...current, checkedAt: now };
        const from = current.checkedAt, until = Math.min(now, from + 40);
        const maze = data.mazes[current.stage]!;
        const movingMs = Math.max(0, Math.min(until, current.inputUntil) - from);
        const next = moveMazePoint(maze, current.position, current.input.x * MAZE_SPEED * movingMs / 1000, current.input.z * MAZE_SPEED * movingMs / 1000);
        const guardFrom = Math.min(until, Math.max(from, current.safeUntil));
        const fraction = (guardFrom - from) / (until - from);
        const guardRunner = guardFrom > from ? { ...current, position: {
            x: current.position.x + (next.x - current.position.x) * fraction,
            z: current.position.z + (next.z - current.position.z) * fraction
        } } : current;
        const guard = until >= current.safeUntil ? guardStep(maze, guardRunner, next, guardFrom, until, data.startsAt)
            : { guards: current.guards, caught: false };
        if (guard.caught) {
            current = { ...current, cell: maze.start, position: mazePoint(maze, maze.start), catches: current.catches + 1,
                revision: current.revision + 1, checkedAt: until, lastMove: until, safeUntil: until + MAZE_SAFE_MS,
                input: { x: 0, z: 0 }, inputUntil: until, guards: [], disguised: false };
            continue;
        }
        const cell = Math.round(next.z) * maze.size + Math.round(next.x);
        current = { ...current, guards: guard.guards, position: next, cell, checkedAt: until };
        if (cell === maze.exit) {
            const elapsed = until - data.startsAt, stage = current.stage + 1, nextMaze = data.mazes[stage];
            current = { ...current, stage, cell: nextMaze?.start ?? cell, position: nextMaze ? mazePoint(nextMaze, nextMaze.start) : next,
                revision: current.revision + 1, input: { x: 0, z: 0 }, inputUntil: until, safeUntil: until + MAZE_SAFE_MS, guards: [],
                splits: [...current.splits, elapsed - current.splits.reduce((sum, time) => sum + time, 0)],
                finishMs: nextMaze ? null : elapsed };
            if (!nextMaze) break;
        }
    }
    return current;
}

function result(round: Round, data: ElfEscapeState): NonNullable<ReturnType<NonNullable<GamePlugin['tick']>>> {
    const finished = data.order.every((id) => data.runners[id]!.finishMs !== null);
    return { round: { ...round, data: { ...data, finished } }, ...(finished ? {
        placements: rankCompetitors(data.order.map((id) => ({ players: [id], value: -Math.round(data.runners[id]!.finishMs! / 10) })))
    } : {}) };
}

function mazeControlInput(held: Set<string>, stick: { x: number; y: number }): MazePoint {
    const x = Number(held.has('arrowright') || held.has('d')) - Number(held.has('arrowleft') || held.has('a'));
    const z = Number(held.has('arrowdown') || held.has('s')) - Number(held.has('arrowup') || held.has('w'));
    const input = x || z ? { x, z } : { x: stick.x, z: stick.y };
    const length = Math.max(1, Math.hypot(input.x, input.z));
    return { x: input.x / length, z: input.z / length };
}

function ElfEscapeView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round), me = data.runners[playerId];
    const [now, setNow] = useState(() => Date.now());
    const [overview, setOverview] = useState(false);
    const keys = useRef(new Set<string>());
    const stick = useRef({ x: 0, y: 0 });
    const flushInput = useRef<(() => void) | null>(null);
    const latest = useRef({ data, me, send, hostClockOffset, active: false });
    const predicted = useRef<{ position: MazePoint; stage: number; catches: number } | null>(null);
    const [localFrame, setLocalFrame] = useState(() => ({ position: me?.position ?? { x: 0, z: 0 }, stage: me?.stage, catches: me?.catches }));
    const active = !!me && now - hostClockOffset >= data.startsAt && me.finishMs === null && !data.finished;
    useEffect(() => { latest.current = { data, me, send, hostClockOffset, active }; }, [data, me, send, hostClockOffset, active]);
    useEffect(() => {
        let frame = 0, previous = performance.now();
        const update = (time: number): void => {
            const current = latest.current, runner = current.me, now = Date.now();
            const hostNow = now - current.hostClockOffset;
            const dt = Math.min(.05, Math.max(0, (time - previous) / 1000));
            previous = time;
            if (runner) {
                const maze = current.data.mazes[Math.min(runner.stage, current.data.mazes.length - 1)]!;
                let local = predicted.current;
                if (local?.stage !== runner.stage || local.catches !== runner.catches) {
                    local = { position: runner.position, stage: runner.stage, catches: runner.catches };
                }
                const active = hostNow >= current.data.startsAt && runner.finishMs === null && !current.data.finished;
                const input = active ? mazeControlInput(keys.current, stick.current) : { x: 0, z: 0 };
                local.position = moveMazePoint(maze, local.position, input.x * MAZE_SPEED * dt, input.z * MAZE_SPEED * dt);
                const projectedMs = Math.max(0, Math.min(hostNow, runner.inputUntil) - runner.checkedAt);
                const projected = moveMazePoint(maze, runner.position, runner.input.x * MAZE_SPEED * projectedMs / 1000, runner.input.z * MAZE_SPEED * projectedMs / 1000);
                const dx = projected.x - local.position.x, dz = projected.z - local.position.z;
                if (Math.hypot(dx, dz) > .01 && runner.inputUntil > current.data.startsAt) {
                    const blend = Math.min(1, dt * 3);
                    local.position = moveMazePoint(maze, local.position, dx * blend, dz * blend);
                }
                predicted.current = local;
                setLocalFrame({ position: local.position, stage: runner.stage, catches: runner.catches });
            }
            setNow(now);
            frame = requestAnimationFrame(update);
        };
        frame = requestAnimationFrame(update);
        return () => { cancelAnimationFrame(frame); };
    }, []);
    useEffect(() => {
        let moving = false;
        const emit = (): void => {
            if (!latest.current.active) { keys.current.clear(); stick.current = { x: 0, y: 0 }; moving = false; return; }
            const input = mazeControlInput(keys.current, stick.current);
            const nextMoving = !!(input.x || input.z);
            if (nextMoving || moving) latest.current.send({ input });
            moving = nextMoving;
        };
        const clear = (): void => { keys.current.clear(); stick.current = { x: 0, y: 0 }; emit(); };
        flushInput.current = emit;
        const timer = window.setInterval(emit, 80);
        window.addEventListener('blur', clear);
        document.addEventListener('visibilitychange', clear);
        return () => { clearInterval(timer); clear(); flushInput.current = null; window.removeEventListener('blur', clear); document.removeEventListener('visibilitychange', clear); };
    }, []);
    if (!me) return <p>This race is underway. You can join the next game.</p>;
    const hostNow = now - hostClockOffset, elapsed = Math.max(0, hostNow - data.startsAt);
    const maze = data.mazes[Math.min(me.stage, 2)]!;
    const point = (cell: number): { x: number; z: number } => {
        const p = mazePoint(maze, cell);
        return { x: (p.x - (maze.size - 1) / 2) * 1.6, z: (p.z - (maze.size - 1) / 2) * 1.6 };
    };
    const countdown = Math.max(0, Math.ceil((data.startsAt - hostNow) / 1000));
    const local = localFrame.stage === me.stage && localFrame.catches === me.catches ? localFrame.position : me.position;
    const position = { x: (local.x - (maze.size - 1) / 2) * 1.6, z: (local.z - (maze.size - 1) / 2) * 1.6 };
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    // Recreate the visual actor on teleports instead of interpolating through maze walls.
    const scenePlayerId = `${playerId}:${me.stage}:${me.catches}`;
    const keyChange = (event: React.KeyboardEvent, down: boolean): void => {
        const key = event.key.toLowerCase();
        if (!['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(key)) return;
        // The joystick has its own keyboard handling.
        if ((event.target as HTMLElement).closest('[data-maze-joystick]')) return;
        event.preventDefault(); event.stopPropagation();
        if (down && active) keys.current.add(key);
        else { keys.current.delete(key); flushInput.current?.(); }
    };
    return <section className="elf-escape" onKeyDownCapture={(event) => { keyChange(event, true); }}
        onKeyUpCapture={(event) => { keyChange(event, false); }}
        onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) { keys.current.clear(); flushInput.current?.(); } }}>
        <header className="maze-header">
            <div><span className="maze-eyebrow">NORTH POLE NIGHT SHIFT</span><h2>Elf Escape</h2></div>
            <div className="maze-clock" aria-label="Total race time">{formatMazeTime(me.finishMs ?? elapsed)}</div>
        </header>
        <ol className="maze-stages">{['The quiet corridors', 'Elf patrol', 'The grand escape'].map((title, i) =>
            <li key={title} className={me.stage === i ? 'current' : me.stage > i ? 'complete' : ''}>
                <strong>{i + 1}</strong><span>{title}<small>{data.mazes[i]!.size} × {data.mazes[i]!.size} · {data.mazes[i]!.patrols.length} guards</small></span>
            </li>)}</ol>
        <p>Find the gold exit. Guards see three tiles ahead and chase anyone they spot. Hide as a present before they see you; a disguise cannot stop a chase. Getting caught restarts this stage, not your clock.</p>
        <div className="maze-status" role="status">{countdown ? `Get ready… ${countdown}` : me.finishMs !== null
            ? `Escaped in ${formatMazeTime(me.finishMs)}! ${data.finished ? 'Race complete.' : 'Waiting for the other runners.'}`
            : `${me.catches ? `Caught ${me.catches} ${me.catches === 1 ? 'time' : 'times'} · ` : ''}Stage ${me.stage + 1} / 3${hostNow < me.safeUntil ? ' · Safe at spawn' : me.guards.some(Boolean) ? ' · Spotted!' : me.disguised ? ' · Disguised' : ' · Keep moving!'}`}</div>
        <div className="maze-scene">
            <PartyArena playerId={scenePlayerId} players={players?.map((player) => player.id === playerId ? { ...player, id: scenePlayerId } : player)} size={maze.size * .8} followCamera={!overview} followCameraZoom={1.4}
                label="Your private 3D maze. Use arrow keys, WASD, or the joystick to reach the gold exit."
                actors={[
                    { id: scenePlayerId, ...position, label: name(playerId), color: '#d94b49', ...(me.disguised ? { kind: 'gift' as const } : {}) },
                    ...(me.finishMs === null ? maze.patrols.map((patrol, i) => {
                        const guard = me.guards[i] ?? elfPose(maze, patrol, elapsed);
                        return { id: `elf-${me.stage}-${i}`, x: (guard.position.x - (maze.size - 1) / 2) * 1.6,
                            z: (guard.position.z - (maze.size - 1) / 2) * 1.6, kind: 'elf' as const,
                            facing: guard.facing, label: `Elf guard ${i + 1}`, color: '#4bba83' };
                    }) : [])
                ]}
                props={[
                    ...maze.walls.map((cell) => ({ id: `wall-${cell}`, kind: 'wall' as const, ...point(cell),
                        width: 1.58, depth: 1.58, height: 1.4, color: '#315957' })),
                    { id: 'exit', kind: 'star', ...point(maze.exit), width: 1.25, depth: 1.25, height: .15, color: '#ffda75' },
                    { id: 'start', kind: 'box', ...point(maze.start), width: 1.25, depth: 1.25, height: .08, color: '#68c6aa' }
                ]} />
            {countdown > 0 && <div className="maze-countdown" aria-hidden="true">{countdown}</div>}
        </div>
        <div className="maze-controls">
            <div data-maze-joystick><VirtualJoystick label="Maze joystick" disabled={!active} onChange={(value) => {
                stick.current = value;
                if (!value.x && !value.y) flushInput.current?.();
            }} /></div>
            <div><p>Hold the joystick or arrow keys / WASD to run<br />Gold tile = exit · Green tile = start</p>
                <button type="button" className="secondary" disabled={!active} aria-pressed={me.disguised}
                    onClick={() => { send({ disguise: !me.disguised }); }}>{me.disguised ? 'Become an elf' : 'Hide as a present'}</button>{' '}
                <button type="button" className="secondary" onClick={() => { setOverview(!overview); }}>{overview ? 'Follow my runner' : 'View full maze'}</button></div>
        </div>
        <div className="maze-results">
            {me.splits.map((time, i) => <span key={i}>Stage {i + 1}: <strong>{formatMazeTime(time)}</strong></span>)}
            {data.order.filter((id) => data.runners[id]!.finishMs !== null).sort((a, b) => data.runners[a]!.finishMs! - data.runners[b]!.finishMs!)
                .map((id) => <span key={id}>{name(id)}: <strong>{formatMazeTime(data.runners[id]!.finishMs!)}</strong></span>)}
        </div>
    </section>;
}

export const elfEscape: GamePlugin = {
    instructions: 'Reach the gold exit. Hide as a present before guards see you; once spotted, they chase until you escape or are caught. Getting caught restarts the current stage.',
    id: 'elf-escape', name: 'Elf Escape', previewPlayerCount: 4,
    createRound: (ids) => create(ids, false), createPreviewRound: (ids) => create(ids, true), addPlayer: (round) => round,
    PlayerView: ElfEscapeView, previewBotAction: () => null,
    play: (round, playerId, action) => {
        const data = state(round), runner = Object.hasOwn(data.runners, playerId) ? data.runners[playerId] : undefined, now = Date.now();
        if (!runner || data.finished || runner.finishMs !== null || now < data.startsAt || typeof action !== 'object' || action === null) return null;
        if ('disguise' in action) {
            if (typeof action.disguise !== 'boolean') return null;
            const checked = advanceRunner(data, runner, now);
            const next = checked.finishMs === null ? { ...checked, disguised: action.disguise } : checked;
            return { ...result(round, { ...data, runners: { ...data.runners, [playerId]: next } }), points: 0 };
        }
        if ('input' in action) {
            const input = action.input;
            if (typeof input !== 'object' || input === null || !('x' in input) || !('z' in input)
                || typeof input.x !== 'number' || typeof input.z !== 'number' || !Number.isFinite(input.x) || !Number.isFinite(input.z)
                || Math.abs(input.x) > 1 || Math.abs(input.z) > 1) return null;
            const checked = advanceRunner(data, runner, now);
            if (checked.finishMs !== null) return { ...result(round, { ...data, runners: { ...data.runners, [playerId]: checked } }), points: 0 };
            const length = Math.max(1, Math.hypot(input.x, input.z));
            const next = { ...checked, input: { x: input.x / length, z: input.z / length }, inputUntil: now + MAZE_INPUT_LEASE_MS };
            return { ...result(round, { ...data, runners: { ...data.runners, [playerId]: next } }), points: 0 };
        }
        if (now - runner.lastMove < MAZE_STEP_MS
            || !('revision' in action) || action.revision !== runner.revision
            || !('direction' in action) || !mazeDirections.some((direction) => direction === action.direction)) return null;
        const checked = advanceRunner(data, runner, now);
        const next = checked.catches !== runner.catches ? checked : moveRunner(data, checked, action.direction as MazeDirection, now);
        if (!next) return null;
        return { ...result(round, { ...data, runners: { ...data.runners, [playerId]: next } }), points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished || now < data.startsAt) return null;
        const runners = { ...data.runners };
        for (const id of data.order) runners[id] = advanceRunner(data, runners[id]!, now);
        let nextBotMove = data.nextBotMove;
        if (data.previewBots.length && now >= nextBotMove) {
            nextBotMove = now + 650;
            for (const id of data.previewBots) {
                const runner = runners[id]!;
                if (runner.finishMs !== null || now - runner.lastMove < MAZE_STEP_MS) continue;
                const maze = data.mazes[runner.stage]!, route = mazeRoute(maze, runner.cell, maze.exit);
                const direction = mazeDirections.find((item) => mazeNeighbour(maze, runner.cell, item) === route[1]);
                if (!direction) throw new Error('An Elf Escape preview runner cannot find the exit.');
                runners[id] = moveRunner(data, runner, direction, now)!;
            }
        }
        return result(round, { ...data, runners, nextBotMove });
    }
};
