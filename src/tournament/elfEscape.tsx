import { useEffect, useRef, useState } from 'react';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import { rankCompetitors } from './scoring';
import PartyArena from './PartyArena';
import { ArcadeJoystick, useArcadeJoystick } from './ArcadeJoystick';
import { caughtByElfAt, createElfMazes, elfPosition, MAZE_COUNTDOWN_MS, MAZE_SAFE_MS, MAZE_SPEED,
    mazeCell, mazePoint, mazeRoute, moveMazePlayer, normalizeMazeInput, type ElfMaze, type MazePoint } from './elfMaze';
import '../styles/elf-escape.css';

export interface MazeRunner {
    stage: number; position: MazePoint; input: MazePoint; inputUntil: number; sequence: number;
    botTarget?: number | undefined; checkedAt: number; safeUntil: number; catches: number; splits: number[]; finishMs: number | null;
}
export interface ElfEscapeState {
    order: string[]; mazes: ElfMaze[]; runners: Record<string, MazeRunner>;
    startsAt: number; finished: boolean; previewBots: string[]; nextBotMove: number;
}
const state = (round: Round): ElfEscapeState => round.data as ElfEscapeState;
export const formatMazeTime = (milliseconds: number): string => `${(Math.round(Math.max(0, milliseconds) / 10) / 100).toFixed(2)}s`;
const INPUT_TIMEOUT = 250;

function create(ids: string[], preview: boolean): Round {
    if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Elf Escape needs 2 to 12 different players.');
    const startsAt = Date.now() + MAZE_COUNTDOWN_MS, mazes = createElfMazes(Math.floor(Math.random() * 4294967296));
    return { id: crypto.randomUUID(), gameId: 'elf-escape', data: {
        order: [...ids], mazes, startsAt, finished: false, previewBots: preview ? ids.slice(1) : [], nextBotMove: startsAt,
        runners: Object.fromEntries(ids.map((id) => [id, { stage: 0, position: mazePoint(mazes[0]!, mazes[0]!.start),
            input: { x: 0, z: 0 }, inputUntil: startsAt, sequence: -1, checkedAt: startsAt,
            safeUntil: startsAt + MAZE_SAFE_MS, catches: 0, splits: [], finishMs: null }]))
    } satisfies ElfEscapeState };
}

function advanceRunner(data: ElfEscapeState, runner: MazeRunner, now: number, bot = false): MazeRunner {
    if (runner.finishMs !== null || now <= runner.checkedAt || now < data.startsAt) return runner;
    const maze = data.mazes[runner.stage]!;
    let input = runner.input;
    let duration = Math.max(0, Math.min(now, runner.inputUntil) - runner.checkedAt) / 1000;
    let botTarget = runner.botTarget;
    if (bot) {
        const cell = mazeCell(maze, runner.position);
        if (botTarget === undefined || Math.hypot(mazePoint(maze, botTarget).x - runner.position.x, mazePoint(maze, botTarget).z - runner.position.z) < .001) {
            botTarget = mazeRoute(maze, cell, maze.exit)[1] ?? cell;
        }
        const target = mazePoint(maze, botTarget);
        input = { x: target.x - runner.position.x, z: target.z - runner.position.z };
        const length = Math.hypot(input.x, input.z);
        if (length) input = { x: input.x / length, z: input.z / length };
        duration = Math.min((now - runner.checkedAt) / 1000, length / MAZE_SPEED);
    }
    const position = moveMazePlayer(maze, runner.position, input, duration);
    const safeStart = Math.max(runner.checkedAt, runner.safeUntil);
    const movementEnd = runner.checkedAt + duration * 1000;
    const safePosition = moveMazePlayer(maze, runner.position, input, Math.max(0, Math.min(duration, (safeStart - runner.checkedAt) / 1000)));
    const movementCaught = safeStart <= movementEnd && caughtByElfAt(maze, safePosition, position, safeStart - data.startsAt, movementEnd - data.startsAt);
    const stationaryCaught = now >= movementEnd && caughtByElfAt(maze, position, position, Math.max(safeStart, movementEnd) - data.startsAt, now - data.startsAt);
    if (now >= runner.safeUntil && (movementCaught || stationaryCaught)) {
        return { ...runner, position: mazePoint(maze, maze.start), input: { x: 0, z: 0 }, inputUntil: now,
            catches: runner.catches + 1, botTarget: undefined, checkedAt: now, safeUntil: now + MAZE_SAFE_MS };
    }
    const moved = { ...runner, position, botTarget, checkedAt: now };
    if (mazeCell(maze, position) !== maze.exit) return moved;
    const elapsed = now - data.startsAt, stage = runner.stage + 1;
    return { ...moved, stage, position: data.mazes[stage] ? mazePoint(data.mazes[stage], data.mazes[stage].start) : position,
        input: { x: 0, z: 0 }, inputUntil: now, botTarget: undefined,
        splits: [...runner.splits, elapsed - runner.splits.reduce((sum, time) => sum + time, 0)],
        safeUntil: now + MAZE_SAFE_MS, finishMs: stage === data.mazes.length ? elapsed : null };
}

function result(round: Round, data: ElfEscapeState): NonNullable<ReturnType<NonNullable<GamePlugin['tick']>>> {
    const finished = data.order.every((id) => data.runners[id]!.finishMs !== null);
    return { round: { ...round, data: { ...data, finished } }, ...(finished ? {
        placements: rankCompetitors(data.order.map((id) => ({ players: [id], value: -Math.round(data.runners[id]!.finishMs! / 10) })))
    } : {}) };
}

function ElfEscapeView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round), me = data.runners[playerId];
    const joystick = useArcadeJoystick();
    const keys = useRef(new Set<string>());
    const latest = useRef({ data, me, send, hostClockOffset });
    useEffect(() => { latest.current = { data, me, send, hostClockOffset }; }, [data, me, send, hostClockOffset]);
    const predicted = useRef<{ position: MazePoint; stage: number; catches: number } | null>(null);
    const sequence = useRef(0);
    const [frame, setFrame] = useState(() => ({ now: Date.now(), position: me?.position ?? { x: 0, z: 0 }, stage: me?.stage, catches: me?.catches }));
    const [overview, setOverview] = useState(false);
    useEffect(() => {
        const down = (event: KeyboardEvent): void => {
            const key = event.key.toLowerCase();
            if (!['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) return;
            if (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT|BUTTON)$/.test(event.target.tagName)) return;
            event.preventDefault(); keys.current.add(key);
        };
        const up = (event: KeyboardEvent): void => { keys.current.delete(event.key.toLowerCase()); };
        const clear = (): void => { keys.current.clear(); joystick.onChange({ x: 0, y: 0 }); };
        window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', clear);
        return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', clear); };
    }, [joystick.onChange]);
    useEffect(() => {
        let frameId = 0, previous = performance.now(), lastSent = 0;
        const update = (time: number): void => {
            const current = latest.current, runner = current.me, now = Date.now(), hostNow = now - current.hostClockOffset;
            const dt = Math.min(.05, Math.max(0, (time - previous) / 1000)); previous = time;
            if (runner) {
                const maze = current.data.mazes[Math.min(runner.stage, current.data.mazes.length - 1)]!;
                const active = hostNow >= current.data.startsAt && runner.finishMs === null && !current.data.finished;
                const pressed = keys.current;
                const keyboard = { x: Number(pressed.has('d') || pressed.has('arrowright')) - Number(pressed.has('a') || pressed.has('arrowleft')),
                    z: Number(pressed.has('s') || pressed.has('arrowdown')) - Number(pressed.has('w') || pressed.has('arrowup')) };
                const input = active ? normalizeMazeInput(keyboard.x || keyboard.z ? keyboard : { x: joystick.vector.current.x, z: joystick.vector.current.y }) : { x: 0, z: 0 };
                let local = predicted.current;
                if (local?.stage !== runner.stage || local.catches !== runner.catches) {
                    local = { position: runner.position, stage: runner.stage, catches: runner.catches };
                }
                local.position = moveMazePlayer(maze, local.position, input, dt);
                // Project the last host snapshot to the present before applying a small correction.
                const projected = moveMazePlayer(maze, runner.position, runner.input,
                    Math.max(0, Math.min(hostNow, runner.inputUntil) - runner.checkedAt) / 1000);
                const dx = projected.x - local.position.x, dz = projected.z - local.position.z;
                const error = Math.hypot(dx, dz);
                if (error > .01 && runner.sequence >= 0) {
                    const correction = Math.min(error, error * Math.min(1, dt * 3));
                    local.position = moveMazePlayer(maze, local.position, { x: dx / error, z: dz / error }, correction / MAZE_SPEED);
                }
                predicted.current = local;
                if (active && time - lastSent >= 50) {
                    lastSent = time;
                    sequence.current = Math.max(sequence.current, runner.sequence + 1);
                    current.send({ input, sequence: sequence.current++, stage: runner.stage, catches: runner.catches });
                }
                setFrame({ now, position: local.position, stage: runner.stage, catches: runner.catches });
            } else setFrame({ now, position: { x: 0, z: 0 }, stage: undefined, catches: undefined });
            frameId = requestAnimationFrame(update);
        };
        frameId = requestAnimationFrame(update);
        return () => { cancelAnimationFrame(frameId); };
    }, [joystick.vector, round.id, playerId]);
    if (!me) return <p>This race is underway. You can join the next game.</p>;
    const hostNow = frame.now - hostClockOffset, elapsed = Math.max(0, hostNow - data.startsAt);
    const maze = data.mazes[Math.min(me.stage, data.mazes.length - 1)]!;
    const worldPoint = (p: MazePoint): MazePoint => ({ x: (p.x - (maze.size - 1) / 2) * 1.6, z: (p.z - (maze.size - 1) / 2) * 1.6 });
    const point = (cell: number): MazePoint => worldPoint(mazePoint(maze, cell));
    const countdown = Math.max(0, Math.ceil((data.startsAt - hostNow) / 1000));
    const position = worldPoint(frame.stage === me.stage && frame.catches === me.catches ? frame.position : me.position);
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    return <section className="elf-escape">
        <header className="maze-header"><div><span className="maze-eyebrow">NORTH POLE NIGHT SHIFT</span><h2>Elf Escape</h2></div>
            <div className="maze-clock" aria-label="Total race time">{formatMazeTime(me.finishMs ?? elapsed)}</div></header>
        <ol className="maze-stages">{['The quiet corridors', 'Elf patrol', 'The grand escape'].map((title, i) =>
            <li key={title} className={me.stage === i ? 'current' : me.stage > i ? 'complete' : ''}>
                <strong>{i + 1}</strong><span>{title}<small>{data.mazes[i]!.size} × {data.mazes[i]!.size} · {data.mazes[i]!.patrols.length} guards</small></span>
            </li>)}</ol>
        <p>Find the glowing gold exit on each floor. Avoid the slowly patrolling elves: getting caught restarts only this stage, not your clock. Fastest total time wins.</p>
        <div className="maze-status" role="status">{countdown ? `Get ready… ${countdown}` : me.finishMs !== null
            ? `Escaped in ${formatMazeTime(me.finishMs)}! ${data.finished ? 'Race complete.' : 'Waiting for the other runners.'}`
            : `${me.catches ? `Caught ${me.catches} ${me.catches === 1 ? 'time' : 'times'} · ` : ''}Stage ${me.stage + 1} / 3${hostNow < me.safeUntil ? ' · Safe at spawn' : ' · Keep moving!'}`}</div>
        <div className="maze-scene">
            <PartyArena playerId={playerId} players={players} size={maze.size * .8} followCamera={!overview} followCameraZoom={1.4}
                label="Your private 3D maze. Use arrow keys, WASD, or the joystick to reach the gold exit."
                actors={[
                    { id: playerId, ...position, label: name(playerId), color: '#d94b49' },
                    ...(me.finishMs === null ? maze.patrols.map((patrol, i) => {
                        const guard = elfPosition(maze, patrol, elapsed), ahead = elfPosition(maze, patrol, elapsed + 50);
                        return { id: `elf-${i}`, ...worldPoint(guard), kind: 'elf' as const,
                            facing: Math.atan2(ahead.x - guard.x, ahead.z - guard.z), label: `Elf patrol ${i + 1}`, color: '#4bba83' };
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
            <ArcadeJoystick onChange={joystick.onChange} label="Maze movement joystick" />
            <div><p>Joystick, arrow keys or WASD to run<br />Gold tile = exit · Green tile = start</p>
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
    instructions: 'Use the joystick, arrows or WASD to run to each gold exit. Avoid elves and finish all floors in the fastest time.',
    id: 'elf-escape', name: 'Elf Escape', previewPlayerCount: 4,
    createRound: (ids) => create(ids, false), createPreviewRound: (ids) => create(ids, true), addPlayer: (round) => round,
    PlayerView: ElfEscapeView, previewBotAction: () => null,
    play: (round, playerId, action) => {
        const data = state(round), runner = Object.hasOwn(data.runners, playerId) ? data.runners[playerId] : undefined, now = Date.now();
        if (!runner || data.finished || runner.finishMs !== null || now < data.startsAt || typeof action !== 'object' || action === null ||
            !('sequence' in action) || !Number.isSafeInteger(action.sequence) || (action.sequence as number) <= runner.sequence ||
            !('stage' in action) || action.stage !== runner.stage || !('catches' in action) || action.catches !== runner.catches ||
            !('input' in action) || typeof action.input !== 'object' || action.input === null ||
            !('x' in action.input) || !('z' in action.input) || typeof action.input.x !== 'number' || typeof action.input.z !== 'number' ||
            !Number.isFinite(action.input.x) || !Number.isFinite(action.input.z)) return null;
        const advanced = advanceRunner(data, runner, now);
        const next = advanced.stage !== runner.stage || advanced.catches !== runner.catches ? advanced : { ...advanced,
            input: normalizeMazeInput({ x: action.input.x, z: action.input.z }), inputUntil: now + INPUT_TIMEOUT, sequence: action.sequence as number };
        return { ...result(round, { ...data, runners: { ...data.runners, [playerId]: next } }), points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished || now < data.startsAt) return null;
        const runners = { ...data.runners };
        for (const id of data.order) runners[id] = advanceRunner(data, runners[id]!, now, data.previewBots.includes(id));
        return result(round, { ...data, runners, nextBotMove: now + 50 });
    }
};
