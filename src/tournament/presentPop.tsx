import { shufflePlayers } from './partyArt';
import PartyArena, { type ArenaPoint } from './PartyArena';
import { rankCompetitors } from './scoring';
import type { Placements } from './types';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/flash-games.css';

interface PopState {
    order: string[];
    safe: string[];
    current: number;
    turn: number;
    available: number[];
    pop: number;
    deadline: number;
    last: { player: string; popped: boolean } | null;
    winners: string[];
    finished: boolean;
    eliminated: string[];
    positions: Record<string, ArenaPoint>;
}

const TURN_MS = 20_000;
const boxes = [0, 1, 2, 3, 4];
const colors = ['#d83c4c', '#28765a', '#f4c944', '#7dbbd5'];
const state = (round: Round): PopState => round.data as PopState;
const randomBox = (): number => Math.floor(Math.random() * boxes.length);
const boxPosition = (box: number): ArenaPoint => ({ x: (box - 2) * 2, z: 0 });
const inReach = (a: ArenaPoint, b: ArenaPoint): boolean => Math.hypot(a.x - b.x, a.z - b.z) <= 1.25;

function PopView({ round, playerId, players, send }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    if (!data.order.includes(playerId)) return <p>This contest is underway. You can play in the next game.</p>;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const active = !data.finished && data.safe[data.current] === playerId;
    const nearby = data.available.find((box) => inReach(data.positions[playerId]!, boxPosition(box)));
    return <section className="flash-game">
        <p>Walk to a present and select it to open it. One contains a surprise confetti pop and knocks its opener out. The presents reset after each pop. Last player standing wins.</p>
        <p><strong>{data.safe.length} players left · Turn {data.turn + 1}</strong></p>
        {data.last && <p role="status">{name(data.last.player)} {data.last.popped ? 'found the confetti and is out!' : 'found a safe present.'}</p>}
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? 'You win!' : `${name(data.winners[0]!)} wins!`}</p>
            : !data.safe.includes(playerId) ? <p role="status">You are out. Watch the others play!</p>
                : <p>{active ? 'Walk close to an unopened present, then select it. If time runs out, one is chosen for you.' : `Waiting for ${name(data.safe[data.current]!)}.`}</p>}
        <PartyArena players={players} label="Present Pop arena: move to a present and select it to open it."
            size={6} playerId={playerId}
            actors={data.order.map((id) => ({ id, ...data.positions[id]!, label: name(id), color: data.safe.includes(id) ? '#d83c4c' : '#777777' }))}
            props={data.available.map((box) => ({ id: `box-${box}`, kind: 'box' as const, ...boxPosition(box), color: colors[box % colors.length]! }))}
            onMove={active ? (point) => {
                const current = data.positions[playerId]!, distance = Math.hypot(point.x - current.x, point.z - current.z);
                if (!distance) return;
                const step = Math.min(1.4, distance) / distance;
                send({ type: 'move', turn: data.turn, x: current.x + (point.x - current.x) * step, z: current.z + (point.z - current.z) * step });
            } : undefined}
            onSelect={active ? (id) => {
                const match = /^box-(\d+)$/.exec(id);
                if (match) send({ turn: data.turn, box: Number(match[1]) });
            } : undefined} />
        {active && <button type="button" disabled={nearby === undefined} onClick={() => { if (nearby !== undefined) send({ turn: data.turn, box: nearby }); }}>Open nearby present</button>}
    </section>;
}

function choose(round: Round, box: number, now: number): { round: Round; awards?: Record<string, number>; placements?: Placements | undefined } {
    const data = state(round);
    const player = data.safe[data.current]!;
    const popped = box === data.pop;
    const safe = popped ? data.safe.filter((id) => id !== player) : data.safe;
    const finished = safe.length === 1;
    const current = popped ? data.current % safe.length : (data.current + 1) % safe.length;
    const next: PopState = {
        ...data, safe, current, turn: data.turn + 1,
        available: popped ? [...boxes] : data.available.filter((value) => value !== box),
        pop: popped ? randomBox() : data.pop, deadline: now + TURN_MS, last: { player, popped },
        winners: finished ? [...safe] : [], finished, eliminated: popped ? [...data.eliminated, player] : data.eliminated
    };
    const placements = finished ? rankCompetitors(data.order.map((id) => ({ players: [id], value: id === safe[0] ? data.order.length : next.eliminated.indexOf(id) }))) : undefined;
    return { round: { ...round, data: next }, ...(finished ? { awards: { [safe[0]!]: 5 }, placements } : {}) };
}

export const presentPop: GamePlugin = {
    id: 'present-pop',
    name: 'Present Pop',
    previewPlayerCount: 4,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Present Pop needs 2 to 12 different players.');
        const order = shufflePlayers(ids);
        return { id: crypto.randomUUID(), gameId: 'present-pop', data: {
            order, safe: [...order], current: 0, turn: 0, available: [...boxes], pop: randomBox(),
            deadline: Date.now() + TURN_MS, last: null, winners: [], finished: false, eliminated: [],
            positions: Object.fromEntries(order.map((id, i) => [id, { x: (i % 6 - 2.5) * 1.4, z: i < 6 ? 4 : -4 }]))
        } };
    },
    addPlayer: (round) => round,
    playerRound: (round) => ({ ...round, data: { ...state(round), pop: -1 } }),
    play: (round, playerId, action) => {
        const data = state(round);
        if (data.finished || Date.now() >= data.deadline || data.safe[data.current] !== playerId
            || typeof action !== 'object' || action === null || !('turn' in action) || action.turn !== data.turn) return null;
        if ('type' in action && action.type === 'move') {
            if (!('x' in action) || !('z' in action) || typeof action.x !== 'number' || typeof action.z !== 'number'
                || !Number.isFinite(action.x) || !Number.isFinite(action.z) || Math.abs(action.x) > 5.5 || Math.abs(action.z) > 5.5
                || Math.hypot(action.x - data.positions[playerId]!.x, action.z - data.positions[playerId]!.z) > 1.5) return null;
            return { round: { ...round, data: { ...data, positions: { ...data.positions, [playerId]: { x: action.x, z: action.z } } } }, points: 0 };
        }
        if (!('box' in action) || typeof action.box !== 'number' || !Number.isInteger(action.box)
            || !data.available.includes(action.box) || !inReach(data.positions[playerId]!, boxPosition(action.box))) return null;
        return { ...choose(round, action.box, Date.now()), points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished || now < data.deadline) return null;
        const box = data.available[Math.floor(Math.random() * data.available.length)]!;
        return choose(round, box, now);
    },
    previewBotAction: (round, id) => {
        const data = state(round);
        if (data.finished || data.safe[data.current] !== id || Date.now() >= data.deadline) return null;
        const box = data.available[0]!, target = boxPosition(box), position = data.positions[id]!;
        if (inReach(position, target)) return { turn: data.turn, box };
        const distance = Math.hypot(target.x - position.x, target.z - position.z);
        const step = Math.min(1.4, distance) / distance;
        return { type: 'move', turn: data.turn, x: position.x + (target.x - position.x) * step, z: position.z + (target.z - position.z) * step };
    },
    PlayerView: PopView
};
