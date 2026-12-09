import { useEffect, useState } from 'react';
import { shufflePlayers } from './partyArt';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/garland-gauntlet.css';

type Height = 'high' | 'low';
type Dodge = 'duck' | 'jump';
interface Team { players: string[]; alive: string[] }
interface GauntletState {
    teams: Team[];
    turn: number;
    height: Height;
    choices: Record<string, Dodge>;
    deadline: number;
    finished: boolean;
    winners: number[];
}

const MAX_TURNS = 8;
const state = (round: Round): GauntletState => round.data as GauntletState;
const randomHeight = (): Height => Math.random() < .5 ? 'high' : 'low';
const duration = (turn: number): number => Math.max(1_600, 3_000 - turn * 200);

function GauntletView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round), index = data.teams.findIndex((team) => team.players.includes(playerId));
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 100);
        return () => { clearInterval(timer); };
    }, []);
    if (index < 0) return <p>This contest is underway. You can play in the next game.</p>;
    const team = data.teams[index]!, other = data.teams[1 - index]!;
    const active = !data.finished && team.alive.includes(playerId) && !Object.hasOwn(data.choices, playerId)
        && now < data.deadline + hostClockOffset;
    const display = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    return <section className="gauntlet-game">
        <p>Watch the rotating garland: jump over a low sweep or duck under a high sweep before time runs out. Wrong or missing dodges are out. After eight sweeps, the team with the higher surviving fraction wins; ties earn 2 points each, otherwise winners earn 5.</p>
        <p><strong>Sweep {Math.min(data.turn + 1, MAX_TURNS)} / {MAX_TURNS} · Your team {team.alive.length}/{team.players.length} · Other team {other.alive.length}/{other.players.length}</strong></p>
        <p>Your team: {team.players.map(display).join(', ')}<br />Other team: {other.players.map(display).join(', ')}</p>
        <svg className="gauntlet-art" viewBox="0 0 240 160" aria-hidden="true">
            <ellipse cx="120" cy="134" rx="100" ry="20" fill="var(--ice)" stroke="var(--ink)" strokeWidth="3" />
            <rect x="113" y="34" width="14" height="103" rx="6" fill="var(--cocoa)" stroke="var(--ink)" strokeWidth="3" />
            <circle cx="120" cy="36" r="13" fill="var(--gold)" stroke="var(--ink)" strokeWidth="3" />
            <g className="gauntlet-sweep">
                <path d={`M25 ${data.height === 'high' ? 65 : 117} Q120 ${data.height === 'high' ? 86 : 138} 215 ${data.height === 'high' ? 65 : 117}`} fill="none" stroke="var(--pine)" strokeWidth="12" strokeLinecap="round" />
                <circle cx="62" cy={data.height === 'high' ? 72 : 124} r="5" fill="var(--candy)" /><circle cx="178" cy={data.height === 'high' ? 72 : 124} r="5" fill="var(--candy)" />
            </g>
        </svg>
        {data.finished ? <p role="status">{data.winners.includes(index) ? data.winners.length === 1 ? 'Your team wins!' : 'Your teams tied!' : 'The other team wins!'}</p>
            : !team.alive.includes(playerId) ? <p role="status">You are out. Cheer on your teammates!</p>
                : Object.hasOwn(data.choices, playerId) ? <p role="status">Dodge locked. Waiting for the sweep.</p>
                    : <><p className="gauntlet-signal"><strong>{data.height === 'low' ? 'LOW SWEEP' : 'HIGH SWEEP'}</strong> · {Math.max(0, ((data.deadline + hostClockOffset - now) / 1000)).toFixed(1)}s</p>
                        <div className="gauntlet-controls">
                            <button type="button" disabled={!active} onClick={() => { send({ turn: data.turn, dodge: 'jump' }); }}>Jump</button>
                            <button type="button" disabled={!active} onClick={() => { send({ turn: data.turn, dodge: 'duck' }); }}>Duck</button>
                        </div></>}
    </section>;
}

export const garlandGauntlet: GamePlugin = {
    id: 'garland-gauntlet', name: 'Garland Gauntlet', mode: 'Teams', previewPlayerCount: 4,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Garland Gauntlet needs 2 to 12 different players.');
        const order = shufflePlayers(ids);
        const teams = [0, 1].map((index) => {
            const players = order.filter((_, i) => i % 2 === index);
            return { players, alive: [...players] };
        });
        return { id: crypto.randomUUID(), gameId: 'garland-gauntlet', data: {
            teams, turn: 0, height: randomHeight(), choices: {}, deadline: Date.now() + duration(0), finished: false, winners: []
        } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round);
        if (data.finished || Date.now() >= data.deadline || !data.teams.some((team) => team.alive.includes(playerId))
            || Object.hasOwn(data.choices, playerId) || typeof action !== 'object' || action === null
            || !('turn' in action) || action.turn !== data.turn || !('dodge' in action) || (action.dodge !== 'duck' && action.dodge !== 'jump')) return null;
        return { round: { ...round, data: { ...data, choices: { ...data.choices, [playerId]: action.dodge } } }, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished || (now < data.deadline && !data.teams.every((team) => team.alive.every((id) => Object.hasOwn(data.choices, id))))) return null;
        const correct = data.height === 'low' ? 'jump' : 'duck';
        const teams = data.teams.map((team) => ({ ...team, alive: team.alive.filter((id) => data.choices[id] === correct) }));
        const finished = teams.some((team) => team.alive.length === 0) || data.turn + 1 >= MAX_TURNS;
        const a = teams[0]!, b = teams[1]!;
        const difference = a.alive.length * b.players.length - b.alive.length * a.players.length;
        const winners = finished ? difference === 0 ? [0, 1] : [difference > 0 ? 0 : 1] : [];
        const awards = finished ? Object.fromEntries(winners.flatMap((index) => teams[index]!.players.map((id) => [id, winners.length === 1 ? 5 : 2]))) : undefined;
        return { round: { ...round, data: { teams, turn: data.turn + 1, height: randomHeight(), choices: {},
            deadline: now + duration(data.turn + 1), finished, winners } }, ...(awards ? { awards } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = state(round);
        if (data.finished || Date.now() >= data.deadline || !data.teams.some((team) => team.alive.includes(id)) || Object.hasOwn(data.choices, id)) return null;
        const correct = data.height === 'low' ? 'jump' : 'duck';
        return { turn: data.turn, dodge: Math.random() < .8 ? correct : correct === 'jump' ? 'duck' : 'jump' };
    },
    PlayerView: GauntletView
};
