import { useEffect, useState } from 'react';
import { shufflePlayers } from './partyArt';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/penguin-parade.css';

type Lane = 0 | 1 | 2;
interface Racer { lane: Lane; distance: number; hits: number }
interface ParadeState {
    order: string[];
    racers: Record<string, Racer>;
    moves: Record<string, Lane>;
    penguins: Lane[];
    turn: number;
    deadline: number;
    finished: boolean;
    winners: string[];
}

const FINISH = 12;
const MAX_TURNS = 24;
const lanes: Lane[] = [0, 1, 2];
const laneNames = ['left', 'middle', 'right'];
const state = (round: Round): ParadeState => round.data as ParadeState;
const duration = (turn: number): number => Math.max(2_400, 4_000 - turn * 100);
function penguins(): Lane[] {
    const first = lanes[Math.floor(Math.random() * lanes.length)]!;
    if (Math.random() < .5) return [first];
    const others = lanes.filter((lane) => lane !== first);
    return [first, others[Math.floor(Math.random() * others.length)]!];
}

function ParadeView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round), me = data.racers[playerId];
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 100);
        return () => { clearInterval(timer); };
    }, []);
    if (!me) return <p>This contest is underway. You can play in the next game.</p>;
    const locked = Object.hasOwn(data.moves, playerId);
    const active = !data.finished && !locked && now < data.deadline + hostClockOffset;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const standings = [...data.order].sort((a, b) => data.racers[b]!.distance - data.racers[a]!.distance);
    return <section className="parade-game">
        <p>Race across the ice! Each wave, choose your lane or an adjacent one. Dodge the penguins to advance; a collision or missed choice costs that step. First to 12 wins 5 points; ties earn 2.</p>
        <p><strong>Wave {Math.min(data.turn + 1, MAX_TURNS)} · Your progress {me.distance}/{FINISH} · {Math.max(0, ((data.deadline + hostClockOffset - now) / 1000)).toFixed(1)}s</strong></p>
        <svg className="parade-art" viewBox="0 0 240 180" role="img" aria-label={`Penguins in ${data.penguins.map((lane) => laneNames[lane]).join(' and ')} lanes; you are in the ${laneNames[me.lane]} lane.`}>
            <rect x="14" y="6" width="212" height="168" rx="14" fill="var(--ice)" stroke="var(--ink)" strokeWidth="3" />
            <path d="M84 8v164 M156 8v164" fill="none" stroke="var(--snow)" strokeWidth="3" strokeDasharray="8 8" />
            {data.penguins.map((lane) => <g key={lane} transform={`translate(${48 + lane * 72} 50)`}>
                <ellipse ry="27" rx="19" fill="var(--night)" stroke="var(--ink)" strokeWidth="3" />
                <ellipse cy="7" ry="15" rx="11" fill="var(--snow)" /><circle cx="-6" cy="-9" r="2" fill="var(--snow)" /><circle cx="6" cy="-9" r="2" fill="var(--snow)" />
                <path d="M-5 -2h10l-5 6z" fill="var(--gold)" />
            </g>)}
            <g transform={`translate(${48 + me.lane * 72} 140)`}>
                <circle r="18" fill="var(--cream)" stroke="var(--ink)" strokeWidth="3" />
                <path d="M-16 -3 L0 -23 L16 -3 Z" fill="var(--candy)" stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" />
            </g>
        </svg>
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'You tied!' : `${data.winners.map(name).join(', ')} ${data.winners.length === 1 ? 'wins' : 'tie'}.`}</p>
            : locked ? <p role="status">Lane locked. Waiting for the wave.</p>
                : <><p>Penguins: {data.penguins.map((lane) => laneNames[lane]).join(' and ')}. Choose your lane:</p>
                    <div className="parade-controls">{lanes.map((lane) => <button key={lane} type="button" disabled={!active || Math.abs(lane - me.lane) > 1}
                        onClick={() => { send({ turn: data.turn, lane }); }}>{laneNames[lane]}</button>)}</div></>}
        <h4>Standings</h4>
        <ol>{standings.map((id) => <li key={id}>{name(id)}{id === playerId ? ' (you)' : ''}: {data.racers[id]!.distance}/{FINISH}, {data.racers[id]!.hits} bumps</li>)}</ol>
    </section>;
}

export const penguinParade: GamePlugin = {
    id: 'penguin-parade', name: 'Penguin Parade', previewPlayerCount: 6,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Penguin Parade needs 2 to 12 different players.');
        const order = shufflePlayers(ids);
        return { id: crypto.randomUUID(), gameId: 'penguin-parade', data: {
            order, racers: Object.fromEntries(order.map((id, i) => [id, { lane: lanes[i % 3]!, distance: 0, hits: 0 }])),
            moves: {}, penguins: penguins(), turn: 0, deadline: Date.now() + duration(0), finished: false, winners: []
        } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round), racer = Object.hasOwn(data.racers, playerId) ? data.racers[playerId] : undefined;
        if (data.finished || Date.now() >= data.deadline || !racer || Object.hasOwn(data.moves, playerId)
            || typeof action !== 'object' || action === null || !('turn' in action) || action.turn !== data.turn
            || !('lane' in action) || (action.lane !== 0 && action.lane !== 1 && action.lane !== 2)
            || Math.abs(action.lane - racer.lane) > 1) return null;
        return { round: { ...round, data: { ...data, moves: { ...data.moves, [playerId]: action.lane } } }, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished || (now < data.deadline && !data.order.every((id) => Object.hasOwn(data.moves, id)))) return null;
        const racers = Object.fromEntries(data.order.map((id) => {
            const racer = data.racers[id]!, move = data.moves[id];
            if (move === undefined) return [id, racer];
            const hit = data.penguins.includes(move);
            return [id, { lane: move, distance: racer.distance + (hit ? 0 : 1), hits: racer.hits + (hit ? 1 : 0) }];
        }));
        const best = Math.max(...data.order.map((id) => racers[id]!.distance));
        const finished = best >= FINISH || data.turn + 1 >= MAX_TURNS;
        const winners = finished ? data.order.filter((id) => racers[id]!.distance === best) : [];
        const awards = finished ? Object.fromEntries(winners.map((id) => [id, winners.length === 1 ? 5 : 2])) : undefined;
        return { round: { ...round, data: { ...data, racers, moves: {}, penguins: penguins(), turn: data.turn + 1,
            deadline: now + duration(data.turn + 1), finished, winners } }, ...(awards ? { awards } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = state(round), racer = data.racers[id];
        if (data.finished || Date.now() >= data.deadline || !racer || Object.hasOwn(data.moves, id)) return null;
        const reachable = lanes.filter((lane) => Math.abs(lane - racer.lane) <= 1);
        const safe = reachable.filter((lane) => !data.penguins.includes(lane));
        const options = safe.length && Math.random() < .8 ? safe : reachable;
        return { turn: data.turn, lane: options[Math.floor(Math.random() * options.length)] };
    },
    PlayerView: ParadeView
};
