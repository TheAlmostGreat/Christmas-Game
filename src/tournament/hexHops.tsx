import { fourPlayers } from './partyArt';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/flash-games.css';

interface Hopper { position: number; alive: boolean }
interface HopState {
    order: string[];
    players: Record<string, Hopper>;
    fallen: number[];
    current: number;
    turn: number;
    winners: string[];
    finished: boolean;
}
const starts = [0, 4, 20, 24];
const state = (round: Round): HopState => round.data as HopState;

function newRound(order: string[]): Round {
    return {
        id: crypto.randomUUID(), gameId: 'hex-hops',
        data: { order, players: Object.fromEntries(order.map((id, i) => [id, { position: starts[i]!, alive: true }])), fallen: [], current: 0, turn: 0, winners: [], finished: false }
    };
}

function adjacent(a: number, b: number): boolean {
    const dx = b % 5 - a % 5, dy = Math.floor(b / 5) - Math.floor(a / 5);
    return (dx === 0 && Math.abs(dy) === 1) || (dy === 0 && Math.abs(dx) === 1) || (dx === -dy && Math.abs(dx) === 1);
}
function available(data: HopState, id: string): number[] {
    const player = data.players[id]!;
    const occupied = new Set(data.order.filter((key) => data.players[key]!.alive).map((key) => data.players[key]!.position));
    return Array.from({ length: 25 }, (_, i) => i).filter((i) => adjacent(player.position, i) && !data.fallen.includes(i) && !occupied.has(i));
}

function HexHopsView({ round, playerId, players, send, preview }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const me = Object.hasOwn(data.players, playerId) ? data.players[playerId] : undefined;
    if (!me) return <p>This contest is underway. You can play in the next game.</p>;
    const active = !data.finished && me.alive && data.order[data.current] === playerId;
    const moves = active ? available(data, playerId) : [];
    const playerNumber = (id: string): number => data.order.indexOf(id) + 1;
    return <section className="flash-game">
        <p><strong>Hex Hops · Turn {data.turn + 1} · {data.order.filter((id) => data.players[id]!.alive).length} left</strong></p>
        <p>Take turns hopping to a neighbouring star. Every tile left behind falls for everyone. Trapped penguins are out; last standing wins 5 points, others earn 1.</p>
        <div className="flash-hex-grid" aria-label="Shared ice field">
            {Array.from({ length: 25 }, (_, i) => {
                const fallen = data.fallen.includes(i);
                const occupant = data.order.find((id) => data.players[id]!.alive && data.players[id]!.position === i);
                const canHop = moves.includes(i);
                return <button key={i} type="button" className={`flash-hex ${fallen ? 'flash-fallen' : ''} ${occupant === playerId ? 'flash-current' : ''} ${occupant && occupant !== playerId ? 'flash-occupied' : ''}`}
                    disabled={!canHop} aria-label={`Row ${Math.floor(i / 5) + 1}, column ${i % 5 + 1}${occupant ? `, penguin ${playerNumber(occupant)}${occupant === playerId ? ', you' : ''}` : fallen ? ', fallen' : canHop ? ', hop here' : ''}`}
                    onClick={() => { send({ turn: data.turn, tile: i }); }}>
                    {occupant ? <span>{playerNumber(occupant)}</span> : fallen ? '·' : canHop ? '✦' : ''}
                </button>;
            })}
        </div>
        <p>You are penguin {playerNumber(playerId)} (gold). {data.order.map((id, i) => `${i + 1}: ${players?.find((player) => player.id === id)?.name ?? 'Player'} (${data.players[id]!.alive ? 'on ice' : 'out'})`).join(' · ')}</p>
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'It is a tie!' : `Penguin${data.winners.length === 1 ? '' : 's'} ${data.winners.map(playerNumber).join(', ')} ${data.winners.length === 1 ? 'wins' : 'tie'}.`}</p>
            : !me.alive ? <p role="status">You are trapped! Watch the remaining penguins finish.</p>
                : !active ? <p role="status">{preview ? 'Waiting for a computer penguin.' : `Waiting for penguin ${data.current + 1}.`}</p>
                    : <p>Tap a starred tile to hop.</p>}
    </section>;
}

export const hexHops: GamePlugin = {
    id: 'hex-hops',
    name: 'Hex Hops',
    playerCount: 4,
    createRound: (ids) => newRound(fourPlayers(ids)),
    createPreviewRound: (ids) => newRound(fourPlayers(ids, false)),
    addPlayer: (round) => round,
    play: (round, id, action) => {
        const data = state(round);
        if (data.finished || data.order[data.current] !== id || !data.players[id]?.alive
            || typeof action !== 'object' || action === null || !('turn' in action) || action.turn !== data.turn
            || !('tile' in action) || typeof action.tile !== 'number' || !Number.isInteger(action.tile) || !available(data, id).includes(action.tile)) return null;
        const players = Object.fromEntries(data.order.map((key) => [key, { ...data.players[key]! }]));
        const fallen = [...data.fallen, players[id]!.position];
        players[id]!.position = action.tile;
        const next: HopState = { ...data, players, fallen, turn: data.turn + 1 };
        let winners: string[] = [];
        for (let passes = data.order.length; passes > 0; passes--) {
            const alive = data.order.filter((key) => players[key]!.alive);
            if (alive.length <= 1) { winners = alive; break; }
            const trapped = alive.filter((key) => available(next, key).length === 0);
            if (trapped.length === 0) break;
            for (const key of trapped) { players[key]!.alive = false; fallen.push(players[key]!.position); }
            if (trapped.length === alive.length) { winners = trapped; break; }
        }
        next.finished = winners.length > 0;
        next.winners = winners;
        if (!next.finished) do { next.current = (next.current + 1) % data.order.length; } while (!players[data.order[next.current]!]!.alive);
        const awards = next.finished ? Object.fromEntries(data.order.map((key) => [key, winners.includes(key) ? winners.length === 1 ? 5 : 2 : 1])) : undefined;
        return { round: { ...round, data: next }, points: 0, ...(awards ? { awards } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = state(round);
        if (data.finished || data.order[data.current] !== id) return null;
        let best: { turn: number; tile: number } | null = null;
        let bestScore = -Infinity;
        for (const tile of available(data, id)) {
            const action = { turn: data.turn, tile };
            const result = hexHops.play(round, id, action);
            if (!result) continue;
            const next = state(result.round);
            const score = (next.players[id]!.alive ? 100 : 0) + (next.winners.includes(id) ? 100 : 0)
                + data.order.filter((key) => key !== id && data.players[key]!.alive && !next.players[key]!.alive).length * 20
                + (next.players[id]!.alive ? available(next, id).length : 0);
            if (score > bestScore) { bestScore = score; best = action; }
        }
        return best;
    },
    PlayerView: HexHopsView
};
