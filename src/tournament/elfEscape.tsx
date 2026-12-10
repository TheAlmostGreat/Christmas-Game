import { useEffect, useRef, useState } from 'react';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import { rankCompetitors } from './scoring';
import PartyArena from './PartyArena';
import { caughtByElf, createElfMazes, elfPosition, MAZE_COUNTDOWN_MS, MAZE_SAFE_MS, MAZE_STEP_MS,
    mazeDirections, mazeNeighbour, mazePoint, mazeRoute, type ElfMaze, type MazeDirection } from './elfMaze';
import '../styles/elf-escape.css';

export interface MazeRunner {
    stage: number; cell: number; revision: number; lastMove: number; checkedAt: number;
    safeUntil: number; catches: number; splits: number[]; finishMs: number | null;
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
            lastMove: startsAt - MAZE_STEP_MS, checkedAt: startsAt, safeUntil: startsAt + MAZE_SAFE_MS, catches: 0, splits: [], finishMs: null }]))
    } satisfies ElfEscapeState };
}

function checkRunner(data: ElfEscapeState, runner: MazeRunner, now: number): MazeRunner {
    if (runner.finishMs !== null || now < data.startsAt) return runner;
    const maze = data.mazes[runner.stage]!;
    const caught = now >= runner.safeUntil && caughtByElf(maze, runner.cell,
        Math.max(runner.checkedAt, runner.safeUntil) - data.startsAt, now - data.startsAt);
    return caught ? { ...runner, cell: maze.start, catches: runner.catches + 1, revision: runner.revision + 1,
        checkedAt: now, lastMove: now, safeUntil: now + MAZE_SAFE_MS } : { ...runner, checkedAt: now };
}

function moveRunner(data: ElfEscapeState, runner: MazeRunner, direction: MazeDirection, now: number): MazeRunner | null {
    const maze = data.mazes[runner.stage]!, next = mazeNeighbour(maze, runner.cell, direction);
    if (next === null || maze.walls.includes(next)) return null;
    if (now >= runner.safeUntil && caughtByElf(maze, runner.cell, now - data.startsAt, now - data.startsAt, next)) {
        return { ...runner, cell: maze.start, catches: runner.catches + 1, revision: runner.revision + 1,
            checkedAt: now, lastMove: now, safeUntil: now + MAZE_SAFE_MS };
    }
    const moved = { ...runner, cell: next, revision: runner.revision + 1, lastMove: now, checkedAt: now };
    if (next !== maze.exit) return moved;
    const elapsed = now - data.startsAt, stage = runner.stage + 1;
    return { ...moved, stage, cell: data.mazes[stage]?.start ?? next,
        splits: [...runner.splits, elapsed - runner.splits.reduce((sum, time) => sum + time, 0)],
        safeUntil: now + MAZE_SAFE_MS, finishMs: stage === 3 ? elapsed : null };
}

function result(round: Round, data: ElfEscapeState): NonNullable<ReturnType<NonNullable<GamePlugin['tick']>>> {
    const finished = data.order.every((id) => data.runners[id]!.finishMs !== null);
    return { round: { ...round, data: { ...data, finished } }, ...(finished ? {
        placements: rankCompetitors(data.order.map((id) => ({ players: [id], value: -Math.round(data.runners[id]!.finishMs! / 10) })))
    } : {}) };
}

function DirectionButton({ direction, active, move }: { direction: MazeDirection; active: boolean; move: (direction: MazeDirection) => void }): React.ReactNode {
    const latest = useRef(move), timer = useRef<ReturnType<typeof setInterval> | undefined>(undefined);
    useEffect(() => { latest.current = move; }, [move]);
    const stop = (): void => { clearInterval(timer.current); timer.current = undefined; };
    useEffect(() => {
        if (!active) stop();
        window.addEventListener('blur', stop);
        return () => { stop(); window.removeEventListener('blur', stop); };
    }, [active]);
    return <button type="button" className={`maze-${direction}`} disabled={!active} aria-label={`Move ${direction}`}
        onPointerDown={(event) => {
            if (!event.isPrimary || event.button !== 0) return;
            stop(); event.currentTarget.setPointerCapture(event.pointerId);
            latest.current(direction); timer.current = setInterval(() => { latest.current(direction); }, MAZE_STEP_MS + 20);
        }}
        onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
        onClick={(event) => { if (event.detail === 0) latest.current(direction); }}>
        {{ up: '↑', right: '→', down: '↓', left: '←' }[direction]}
    </button>;
}

function ElfEscapeView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round), me = data.runners[playerId];
    const [now, setNow] = useState(() => Date.now());
    const [overview, setOverview] = useState(false);
    useEffect(() => {
        let frame = 0;
        const update = (): void => { setNow(Date.now()); frame = requestAnimationFrame(update); };
        frame = requestAnimationFrame(update);
        return () => { cancelAnimationFrame(frame); };
    }, []);
    if (!me) return <p>This race is underway. You can join the next game.</p>;
    const hostNow = now - hostClockOffset, elapsed = Math.max(0, hostNow - data.startsAt);
    const maze = data.mazes[Math.min(me.stage, 2)]!;
    const point = (cell: number): { x: number; z: number } => {
        const p = mazePoint(maze, cell);
        return { x: (p.x - (maze.size - 1) / 2) * 1.6, z: (p.z - (maze.size - 1) / 2) * 1.6 };
    };
    const active = hostNow >= data.startsAt && me.finishMs === null && !data.finished;
    const move = (direction: MazeDirection): void => { if (active) send({ revision: me.revision, direction }); };
    const countdown = Math.max(0, Math.ceil((data.startsAt - hostNow) / 1000));
    const position = point(me.cell);
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    return <section className="elf-escape">
        <header className="maze-header">
            <div><span className="maze-eyebrow">NORTH POLE NIGHT SHIFT</span><h2>Elf Escape</h2></div>
            <div className="maze-clock" aria-label="Total race time">{formatMazeTime(me.finishMs ?? elapsed)}</div>
        </header>
        <ol className="maze-stages">{['The quiet corridors', 'Elf patrol', 'The grand escape'].map((title, i) =>
            <li key={title} className={me.stage === i ? 'current' : me.stage > i ? 'complete' : ''}>
                <strong>{i + 1}</strong><span>{title}<small>{data.mazes[i]!.size} × {data.mazes[i]!.size} · {data.mazes[i]!.patrols.length} guards</small></span>
            </li>)}</ol>
        <p>Find the glowing gold exit on each floor. Avoid the slowly patrolling elves: getting caught restarts only this stage, not your clock. Fastest total time wins.</p>
        <div className="maze-status" role="status">{countdown ? `Get ready… ${countdown}` : me.finishMs !== null
            ? `Escaped in ${formatMazeTime(me.finishMs)}! ${data.finished ? 'Race complete.' : 'Waiting for the other runners.'}`
            : `${me.catches ? `Caught ${me.catches} ${me.catches === 1 ? 'time' : 'times'} · ` : ''}Stage ${me.stage + 1} / 3${hostNow < me.safeUntil ? ' · Safe at spawn' : ' · Keep moving!'}`}</div>
        <div className="maze-scene">
            <PartyArena playerId={playerId} players={players} size={maze.size * .8} followCamera={!overview}
                label="Your private 3D maze. Use arrow keys, WASD, or the direction buttons to reach the gold exit."
                actors={[
                    { id: playerId, ...position, label: name(playerId), color: '#d94b49' },
                    ...(me.finishMs === null ? maze.patrols.map((patrol, i) => {
                        const guard = elfPosition(maze, patrol, elapsed), ahead = elfPosition(maze, patrol, elapsed + 50);
                        return { id: `elf-${i}`, x: (guard.x - (maze.size - 1) / 2) * 1.6,
                            z: (guard.z - (maze.size - 1) / 2) * 1.6, kind: 'elf' as const,
                            facing: Math.atan2(ahead.x - guard.x, ahead.z - guard.z), label: `Elf patrol ${i + 1}`, color: '#4bba83' };
                    }) : [])
                ]}
                props={[
                    ...maze.walls.map((cell) => ({ id: `wall-${cell}`, kind: 'wall' as const, ...point(cell),
                        width: 1.58, depth: 1.58, height: 1.4, color: '#315957' })),
                    { id: 'exit', kind: 'star', ...point(maze.exit), width: 1.25, depth: 1.25, height: .15, color: '#ffda75' },
                    { id: 'start', kind: 'box', ...point(maze.start), width: 1.25, depth: 1.25, height: .08, color: '#68c6aa' }
                ]}
                onMove={active ? (target) => {
                    const dx = target.x - position.x, dz = target.z - position.z;
                    if (Math.max(Math.abs(dx), Math.abs(dz)) < .1) return;
                    move(Math.abs(dx) > Math.abs(dz) ? dx > 0 ? 'right' : 'left' : dz > 0 ? 'down' : 'up');
                } : undefined} />
            {countdown > 0 && <div className="maze-countdown" aria-hidden="true">{countdown}</div>}
        </div>
        <div className="maze-controls">
            <div className="maze-dpad" aria-label="Maze direction controls">{mazeDirections.map((direction) =>
                <DirectionButton key={direction} direction={direction} active={active} move={move} />)}</div>
            <div><p>Arrow keys / WASD to run<br />Gold tile = exit · Green tile = start</p>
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
    id: 'elf-escape', name: 'Elf Escape', previewPlayerCount: 4,
    createRound: (ids) => create(ids, false), createPreviewRound: (ids) => create(ids, true), addPlayer: (round) => round,
    PlayerView: ElfEscapeView, previewBotAction: () => null,
    play: (round, playerId, action) => {
        const data = state(round), runner = Object.hasOwn(data.runners, playerId) ? data.runners[playerId] : undefined, now = Date.now();
        if (!runner || data.finished || runner.finishMs !== null || now < data.startsAt || now - runner.lastMove < MAZE_STEP_MS
            || typeof action !== 'object' || action === null || !('revision' in action) || action.revision !== runner.revision
            || !('direction' in action) || !mazeDirections.some((direction) => direction === action.direction)) return null;
        const checked = checkRunner(data, runner, now);
        const next = checked.catches !== runner.catches ? checked : moveRunner(data, checked, action.direction as MazeDirection, now);
        if (!next) return null;
        return { ...result(round, { ...data, runners: { ...data.runners, [playerId]: next } }), points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished || now < data.startsAt) return null;
        const runners = { ...data.runners };
        for (const id of data.order) runners[id] = checkRunner(data, runners[id]!, now);
        let nextBotMove = data.nextBotMove;
        if (data.previewBots.length && now >= nextBotMove) {
            nextBotMove = now + 650;
            for (const id of data.previewBots) {
                const runner = runners[id]!;
                if (runner.finishMs !== null || now - runner.lastMove < MAZE_STEP_MS) continue;
                const maze = data.mazes[runner.stage]!, route = mazeRoute(maze, runner.cell, maze.exit);
                const direction = mazeDirections.find((item) => mazeNeighbour(maze, runner.cell, item) === route[1]);
                if (!direction) throw new Error('An Elf Escape preview runner cannot find the exit.');
                // Wait for an elf to pass instead of walking into its patrol.
                if (now >= runner.safeUntil && caughtByElf(maze, runner.cell, now - data.startsAt, now - data.startsAt, route[1])) continue;
                runners[id] = moveRunner(data, runner, direction, now)!;
            }
        }
        return result(round, { ...data, runners, nextBotMove });
    }
};
