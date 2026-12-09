import { Present, festiveColors, shufflePlayers } from './partyArt';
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
}

const TURN_MS = 20_000;
const boxes = [0, 1, 2, 3, 4];
const state = (round: Round): PopState => round.data as PopState;
const randomBox = (): number => Math.floor(Math.random() * boxes.length);

function PopView({ round, playerId, players, send }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    if (!data.order.includes(playerId)) return <p>This contest is underway. You can play in the next game.</p>;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const active = !data.finished && data.safe[data.current] === playerId;
    return <section className="flash-game">
        <p>Take turns opening presents. One contains a surprise confetti pop and knocks its opener out. The presents reset after each pop. Last player standing wins 5 points.</p>
        <p><strong>{data.safe.length} players left · Turn {data.turn + 1}</strong></p>
        {data.last && <p role="status">{name(data.last.player)} {data.last.popped ? 'found the confetti and is out!' : 'found a safe present.'}</p>}
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? 'You win!' : `${name(data.winners[0]!)} wins!`}</p>
            : !data.safe.includes(playerId) ? <p role="status">You are out. Watch the others play!</p>
                : <p>{active ? 'Choose a present. If time runs out, one is chosen for you.' : `Waiting for ${name(data.safe[data.current]!)}.`}</p>}
        <div className="flash-gifts">
            {boxes.map((box) => <button key={box} type="button" disabled={!active || !data.available.includes(box)}
                onClick={() => { send({ turn: data.turn, box }); }} aria-label={`Present ${box + 1}${data.available.includes(box) ? '' : ', already opened'}`}>
                <Present color={festiveColors[box % festiveColors.length]!} /><span>{data.available.includes(box) ? `Present ${box + 1}` : 'Opened'}</span>
            </button>)}
        </div>
    </section>;
}

function choose(round: Round, box: number, now: number): { round: Round; awards?: Record<string, number> } {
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
        winners: finished ? [...safe] : [], finished
    };
    return { round: { ...round, data: next }, ...(finished ? { awards: { [safe[0]!]: 5 } } : {}) };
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
            deadline: Date.now() + TURN_MS, last: null, winners: [], finished: false
        } };
    },
    addPlayer: (round) => round,
    playerRound: (round) => ({ ...round, data: { ...state(round), pop: -1 } }),
    play: (round, playerId, action) => {
        const data = state(round);
        if (data.finished || Date.now() >= data.deadline || data.safe[data.current] !== playerId
            || typeof action !== 'object' || action === null || !('turn' in action) || action.turn !== data.turn
            || !('box' in action) || typeof action.box !== 'number' || !Number.isInteger(action.box) || !data.available.includes(action.box)) return null;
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
        return { turn: data.turn, box: data.available[Math.floor(Math.random() * data.available.length)] };
    },
    PlayerView: PopView
};
