import { useState } from 'react';
import { fourPlayers } from './partyArt';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/flash-games.css';

interface Penguin { x: number; y: number; alive: boolean }
interface IceState {
    order: string[];
    players: Record<string, Penguin>;
    current: number;
    turn: number;
    winners: string[];
    finished: boolean;
}
const directions = [
    { label: 'North', x: 0, y: -1 }, { label: 'North-east', x: 1, y: -1 },
    { label: 'East', x: 1, y: 0 }, { label: 'South-east', x: 1, y: 1 },
    { label: 'South', x: 0, y: 1 }, { label: 'South-west', x: -1, y: 1 },
    { label: 'West', x: -1, y: 0 }, { label: 'North-west', x: -1, y: -1 }
];
const arrows = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'];
const starts = [{ x: 50, y: 28 }, { x: 72, y: 50 }, { x: 50, y: 72 }, { x: 28, y: 50 }];
const radius = (turn: number): number => Math.max(0, 44 - Math.floor(turn / 2) * 2);
const outside = (p: Penguin, r: number): boolean => Math.hypot(p.x - 50, p.y - 50) > r;
const state = (round: Round): IceState => round.data as IceState;

function newRound(order: string[]): Round {
    return {
        id: crypto.randomUUID(), gameId: 'ice-bump',
        data: { order, players: Object.fromEntries(order.map((id, i) => [id, { ...starts[i]!, alive: true }])), current: 0, turn: 0, winners: [], finished: false }
    };
}

function IceBumpView({ round, playerId, players, send, preview }: PlayerGameProps): React.ReactNode {
    const [direction, setDirection] = useState(0);
    const [power, setPower] = useState(2);
    const data = state(round);
    const me = Object.hasOwn(data.players, playerId) ? data.players[playerId] : undefined;
    if (!me) return <p>This contest is underway. You can play in the next game.</p>;
    const active = !data.finished && me.alive && data.order[data.current] === playerId;
    const playerNumber = (id: string): number => data.order.indexOf(id) + 1;
    return <section className="flash-game">
        <p><strong>Ice Bump · Turn {data.turn + 1} · {Object.values(data.players).filter((p) => p.alive).length} left</strong></p>
        <p>Take turns sliding! Knock rivals off the shrinking rink, but stay on the ice yourself. Last penguin standing wins 5 points; others earn 1.</p>
        <svg className="flash-board" viewBox="0 0 100 100" role="img" aria-label="Shared ice rink with remaining penguins">
            <circle cx="50" cy="50" r="46" fill="var(--night)" />
            <circle cx="50" cy="50" r={radius(data.turn)} fill="var(--ice)" stroke="var(--ink)" strokeWidth="2" />
            {data.order.map((id, i) => {
                const p = data.players[id]!;
                return p.alive ? <g key={id} transform={`translate(${p.x} ${p.y})`}>
                    <ellipse ry="5.5" rx="4.5" fill={id === playerId ? 'var(--candy)' : 'var(--pine)'} stroke="var(--ink)" strokeWidth="1.3" />
                    <ellipse cy="1" rx="2.5" ry="3" fill="var(--snow)" />
                    <text y="3" textAnchor="middle" fontSize="5" fontWeight="bold" fill="var(--ink)">{i + 1}</text>
                </g> : null;
            })}
        </svg>
        <p>You are penguin {playerNumber(playerId)} (red). {data.order.map((id, i) => `${i + 1}: ${players?.find((player) => player.id === id)?.name ?? 'Player'} (${data.players[id]!.alive ? 'on ice' : 'out'})`).join(' · ')}</p>
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'It is a tie!' : `Penguin${data.winners.length === 1 ? '' : 's'} ${data.winners.map(playerNumber).join(', ')} ${data.winners.length === 1 ? 'wins' : 'tie'}.`}</p>
            : !me.alive ? <p role="status">You fell off! Watch the remaining penguins finish.</p>
                : !active ? <p role="status">{preview ? 'Waiting for a computer penguin.' : `Waiting for penguin ${data.current + 1}.`}</p>
                    : <>
                        <p><strong>Your turn · {directions[direction]!.label} · Power {power}</strong></p>
                        <div className="flash-directions" aria-label="Choose slide direction">
                            {[7, 0, 1, 6, 2, 5, 4, 3].map((i) => <button key={i} type="button" className={direction === i ? 'flash-selected' : ''} aria-label={directions[i]!.label} aria-pressed={direction === i} onClick={() => { setDirection(i); }}>{arrows[i]}</button>)}
                        </div>
                        <div className="flash-row" aria-label="Choose power">
                            {[1, 2, 3].map((n) => <button key={n} type="button" className={power === n ? 'flash-selected' : ''} aria-pressed={power === n} onClick={() => { setPower(n); }}>Power {n}</button>)}
                        </div>
                        <button type="button" onClick={() => { send({ turn: data.turn, direction, power }); }}>Slide!</button>
                    </>}
    </section>;
}

export const iceBump: GamePlugin = {
    id: 'ice-bump',
    name: 'Ice Bump',
    playerCount: 4,
    createRound: (ids) => newRound(fourPlayers(ids)),
    createPreviewRound: (ids) => newRound(fourPlayers(ids, false)),
    addPlayer: (round) => round,
    play: (round, id, action) => {
        const data = state(round);
        if (data.finished || data.order[data.current] !== id || !data.players[id]?.alive
            || typeof action !== 'object' || action === null || !('turn' in action) || action.turn !== data.turn
            || !('direction' in action) || typeof action.direction !== 'number' || !Number.isInteger(action.direction) || action.direction < 0 || action.direction >= directions.length
            || !('power' in action) || typeof action.power !== 'number' || !Number.isInteger(action.power) || action.power < 1 || action.power > 3) return null;
        const players = Object.fromEntries(data.order.map((key) => [key, { ...data.players[key]! }]));
        const shooter = players[id]!;
        const vector = directions[action.direction]!;
        const length = Math.hypot(vector.x, vector.y);
        const dx = vector.x / length, dy = vector.y / length;
        const hit = new Set<string>();
        const originalRadius = radius(data.turn);
        for (let step = 0; step < action.power * 9; step++) {
            shooter.x += dx; shooter.y += dy;
            if (outside(shooter, originalRadius)) { shooter.alive = false; break; }
            for (const otherId of data.order) {
                const other = players[otherId]!;
                if (otherId === id || !other.alive || hit.has(otherId) || Math.hypot(shooter.x - other.x, shooter.y - other.y) >= 9) continue;
                hit.add(otherId);
                other.x += dx * action.power * 12; other.y += dy * action.power * 12;
                if (outside(other, originalRadius)) other.alive = false;
            }
        }
        const turn = data.turn + 1;
        for (const player of Object.values(players)) if (player.alive && outside(player, radius(turn))) player.alive = false;
        const alive = data.order.filter((key) => players[key]!.alive);
        const finished = alive.length <= 1;
        const winners = alive.length === 1 ? alive : finished ? data.order.filter((key) => data.players[key]!.alive) : [];
        let current = data.current;
        if (!finished) do { current = (current + 1) % data.order.length; } while (!players[data.order[current]!]!.alive);
        const next: IceState = { ...data, players, current, turn, winners, finished };
        const awards = finished ? Object.fromEntries(data.order.map((key) => [key, winners.includes(key) ? winners.length === 1 ? 5 : 2 : 1])) : undefined;
        return { round: { ...round, data: next }, points: 0, ...(awards ? { awards } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = state(round);
        if (data.finished || data.order[data.current] !== id) return null;
        let best: { turn: number; direction: number; power: number } | null = null;
        let bestScore = -Infinity;
        for (let direction = 0; direction < 8; direction++) for (let power = 1; power <= 3; power++) {
            const action = { turn: data.turn, direction, power };
            const result = iceBump.play(round, id, action);
            if (!result) continue;
            const next = state(result.round);
            const p = next.players[id]!;
            const score = (p.alive ? 100 : 0) + (data.order.filter((key) => key !== id && data.players[key]!.alive && !next.players[key]!.alive).length * 40)
                - Math.hypot(p.x - 50, p.y - 50) * .1;
            if (score > bestScore) { bestScore = score; best = action; }
        }
        return best;
    },
    PlayerView: IceBumpView
};
