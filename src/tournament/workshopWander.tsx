import { useEffect, useState } from 'react';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/flash-games.css';
import '../styles/workshop-wander.css';

type Direction = 'up' | 'down' | 'left' | 'right';
interface Floor { walls: number[]; start: number; exit: number; boxes: number[] }
interface Explorer { floor: number; position: number; boxes: number[]; moves: number; revision: number }
interface WanderState {
    order: string[];
    explorers: Record<string, Explorer>;
    deadline: number;
    previewBots: string[];
    nextBotMove: number;
    finished: boolean;
    winners: string[];
}

const layouts = [
    ['###.E', '###..', '###..', '###..', 'S.B..'],
    ['E.###', '..###', '..###', '..###', '..B.S'],
    ['S####', '.###E', 'B###.', '..##.', '.....']
];
const floors: Floor[] = layouts.map((rows) => {
    const cells = rows.join('').split('');
    return { walls: cells.flatMap((cell, i) => cell === '#' ? [i] : []), start: cells.indexOf('S'),
        exit: cells.indexOf('E'), boxes: cells.flatMap((cell, i) => cell === 'B' ? [i] : []) };
});
const directions: Direction[] = ['up', 'right', 'down', 'left'];
const state = (round: Round): WanderState => round.data as WanderState;
const initialExplorer = (): Explorer => ({ floor: 0, position: floors[0]!.start, boxes: [...floors[0]!.boxes], moves: 0, revision: 0 });

function neighbour(cell: number, direction: Direction): number | null {
    const x = cell % 5, y = Math.floor(cell / 5);
    const nx = x + (direction === 'right' ? 1 : direction === 'left' ? -1 : 0);
    const ny = y + (direction === 'down' ? 1 : direction === 'up' ? -1 : 0);
    return nx < 0 || nx >= 5 || ny < 0 || ny >= 5 ? null : ny * 5 + nx;
}

function moveOnFloor(explorer: Explorer, direction: Direction): Explorer | null {
    const floor = floors[explorer.floor]!, next = neighbour(explorer.position, direction);
    if (next === null || floor.walls.includes(next)) return null;
    let boxes = explorer.boxes;
    if (boxes.includes(next)) {
        const beyond = neighbour(next, direction);
        if (beyond === null || floor.walls.includes(beyond) || boxes.includes(beyond)) return null;
        boxes = boxes.map((cell) => cell === next ? beyond : cell);
    }
    return { ...explorer, position: next, boxes, moves: explorer.moves + 1, revision: explorer.revision + 1 };
}

/** Find a route around the movable toy crates, including pushes. */
export function solveFloor(explorer: Explorer): Direction | null {
    const floor = floors[explorer.floor]!;
    const queue: { explorer: Explorer; first: Direction | null }[] = [{ explorer, first: null }];
    const key = (item: Explorer): string => `${item.position}:${[...item.boxes].sort((a, b) => a - b).join(',')}`;
    const seen = new Set([key(explorer)]);
    for (const current of queue) {
        if (current.explorer.position === floor.exit) return current.first;
        for (const direction of directions) {
            const next = moveOnFloor(current.explorer, direction);
            if (!next || seen.has(key(next))) continue;
            seen.add(key(next));
            queue.push({ explorer: next, first: current.first ?? direction });
        }
    }
    return null;
}

function advance(explorer: Explorer, direction: Direction): Explorer | null {
    const next = moveOnFloor(explorer, direction);
    if (next?.position !== floors[explorer.floor]!.exit) return next;
    const nextFloor = explorer.floor + 1;
    return nextFloor === floors.length ? { ...next, floor: nextFloor } : {
        ...next, floor: nextFloor, position: floors[nextFloor]!.start, boxes: [...floors[nextFloor]!.boxes]
    };
}

function finish(round: Round, winners: string[]): { round: Round; awards: Record<string, number> } {
    const data = state(round);
    return { round: { ...round, data: { ...data, finished: true, winners } },
        awards: Object.fromEntries(winners.map((id) => [id, winners.length === 1 ? 5 : 2])) };
}

function WanderView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round), me = data.explorers[playerId];
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 250);
        return () => { clearInterval(timer); };
    }, []);
    if (!me) return <p>This contest is underway. You can play in the next game.</p>;
    const floor = floors[Math.min(me.floor, floors.length - 1)]!;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const active = !data.finished && now < data.deadline + hostClockOffset;
    return <section className="flash-game">
        <p>Race through three workshop floors. Push toy crates out of the way and reach each gold doorway. The first to finish wins 5 points. At the time limit, the highest floor wins, then the closest to its doorway; ties earn 2 each.</p>
        <p><strong>Floor {Math.min(me.floor + 1, 3)} / 3 · {Math.max(0, Math.ceil((data.deadline + hostClockOffset - now) / 1000))}s · {me.moves} moves</strong></p>
        <svg className="flash-board" viewBox="0 0 250 250" role="img" aria-label="Workshop floor. You are the red elf; brown crates can be pushed, and the gold star is the doorway.">
            {Array.from({ length: 25 }, (_, cell) => {
                const x = cell % 5 * 50, y = Math.floor(cell / 5) * 50;
                return <g key={cell}>
                    <rect x={x + 1} y={y + 1} width="48" height="48" rx="4" fill={floor.walls.includes(cell) ? 'var(--pine)' : 'var(--cream)'} stroke="var(--ink)" strokeWidth="2" />
                    {cell === floor.exit && <text x={x + 25} y={y + 34} textAnchor="middle" fontSize="30" fill="var(--gold)">★</text>}
                    {me.boxes.includes(cell) && <g><rect x={x + 8} y={y + 8} width="34" height="34" rx="4" fill="var(--cocoa)" stroke="var(--ink)" strokeWidth="3" /><path d={`M${x + 9} ${y + 25}h32 M${x + 25} ${y + 9}v32`} stroke="var(--gold)" strokeWidth="3" /></g>}
                    {cell === me.position && <g><circle cx={x + 25} cy={y + 26} r="15" fill="var(--cream)" stroke="var(--ink)" strokeWidth="3" /><path d={`M${x + 10} ${y + 23}l15 -17 15 17z`} fill="var(--candy)" stroke="var(--ink)" strokeWidth="3" /></g>}
                </g>;
            })}
        </svg>
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'You tied!' : `${data.winners.map(name).join(', ')} ${data.winners.length === 1 ? 'wins' : 'tie'}.`}</p>
            : <>
                <div className="wander-directions">
                    <span /><button type="button" disabled={!active} aria-label="Move up" onClick={() => { send({ revision: me.revision, direction: 'up' }); }}>↑</button><span />
                    <button type="button" disabled={!active} aria-label="Move left" onClick={() => { send({ revision: me.revision, direction: 'left' }); }}>←</button>
                    <button type="button" disabled={!active} aria-label="Move down" onClick={() => { send({ revision: me.revision, direction: 'down' }); }}>↓</button>
                    <button type="button" disabled={!active} aria-label="Move right" onClick={() => { send({ revision: me.revision, direction: 'right' }); }}>→</button>
                </div>
                <button type="button" className="secondary" disabled={!active} onClick={() => { send({ revision: me.revision, direction: 'reset' }); }}>Reset this floor</button>
            </>}
    </section>;
}

function create(ids: string[], preview: boolean): Round {
    if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Workshop Wander needs 2 to 12 different players.');
    const now = Date.now();
    return { id: crypto.randomUUID(), gameId: 'workshop-wander', data: {
        order: [...ids], explorers: Object.fromEntries(ids.map((id) => [id, initialExplorer()])), deadline: now + 90_000,
        previewBots: preview ? ids.slice(1) : [], nextBotMove: now + 1_500, finished: false, winners: []
    } };
}

export const workshopWander: GamePlugin = {
    id: 'workshop-wander', name: 'Workshop Wander', previewPlayerCount: 4,
    createRound: (ids) => create(ids, false), createPreviewRound: (ids) => create(ids, true), addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round), explorer = Object.hasOwn(data.explorers, playerId) ? data.explorers[playerId] : undefined;
        if (data.finished || Date.now() >= data.deadline || !explorer || typeof action !== 'object' || action === null
            || !('revision' in action) || action.revision !== explorer.revision || !('direction' in action) || typeof action.direction !== 'string') return null;
        let next: Explorer | null;
        if (action.direction === 'reset') next = { ...explorer, position: floors[explorer.floor]!.start,
            boxes: [...floors[explorer.floor]!.boxes], revision: explorer.revision + 1 };
        else if (directions.some((item) => item === action.direction)) next = advance(explorer, action.direction as Direction);
        else return null;
        if (!next) return null;
        const updated = { ...round, data: { ...data, explorers: { ...data.explorers, [playerId]: next } } };
        return { ...(next.floor === floors.length ? finish(updated, [playerId]) : { round: updated }), points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished) return null;
        if (now >= data.deadline) {
            const progress = (id: string): number => {
                const item = data.explorers[id]!, exit = floors[item.floor]!.exit;
                return item.floor * 100 - Math.abs(item.position % 5 - exit % 5) - Math.abs(Math.floor(item.position / 5) - Math.floor(exit / 5));
            };
            const best = Math.max(...data.order.map(progress));
            return finish(round, data.order.filter((id) => progress(id) === best));
        }
        if (!data.previewBots.length || now < data.nextBotMove) return null;
        const explorers = { ...data.explorers };
        const winners: string[] = [];
        for (const id of data.previewBots) {
            const explorer = explorers[id]!, direction = solveFloor(explorer);
            if (!direction) throw new Error('A workshop preview bot cannot find a route.');
            explorers[id] = advance(explorer, direction)!;
            if (explorers[id].floor === floors.length) winners.push(id);
        }
        const updated = { ...round, data: { ...data, explorers, nextBotMove: now + 1_500 } };
        return winners.length ? finish(updated, winners) : { round: updated };
    },
    previewBotAction: () => null,
    PlayerView: WanderView
};
