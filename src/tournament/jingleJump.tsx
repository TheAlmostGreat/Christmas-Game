import { useEffect, useState } from 'react';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/jingle-jump.css';

interface JumpState {
    order: string[];
    alive: string[];
    jumped: string[];
    turn: number;
    phase: 'ready' | 'jump' | 'finished';
    deadline: number;
    winners: string[];
}

const READY_MS = 2_000;
const JUMP_MS = 1_200;
const MAX_TURNS = 8;
const state = (round: Round): JumpState => round.data as JumpState;

function JumpView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 100);
        return () => { clearInterval(timer); };
    }, []);
    if (!data.order.includes(playerId)) return <p>This contest is underway. You can play in the next game.</p>;
    const alive = data.alive.includes(playerId), jumped = data.jumped.includes(playerId);
    const canJump = data.phase === 'jump' && alive && !jumped && now < data.deadline + hostClockOffset;
    const names = data.winners.map((id) => players?.find((player) => player.id === id)?.name ?? 'Player').join(', ');
    return <section className="jingle-game">
        <p>Jump the swinging garland when the signal says JUMP! Miss a jump and you are out. The last player standing wins 5 points; survivors after eight swings or simultaneous final misses tie for 2 each.</p>
        <p><strong>Swing {Math.min(data.turn + 1, MAX_TURNS)} / {MAX_TURNS} · {data.alive.length} still in</strong></p>
        <svg className="jingle-art" viewBox="0 0 240 160" aria-hidden="true">
            <path d="M5 140 Q120 120 235 140 V160 H5Z" fill="var(--snow)" />
            <circle cx="120" cy="72" r="36" fill="var(--cream)" stroke="var(--ink)" strokeWidth="3" />
            <path d="M86 63 Q91 20 122 22 L157 54 Q125 43 86 63Z" fill="var(--candy)" stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" />
            <circle cx="107" cy="72" r="3" fill="var(--ink)" /><circle cx="133" cy="72" r="3" fill="var(--ink)" />
            <path d="M111 87 Q120 95 129 87" fill="none" stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" />
            <path d={data.phase === 'jump' ? 'M20 111 Q120 150 220 111' : 'M20 38 Q120 8 220 38'} fill="none" stroke="var(--pine)" strokeWidth="8" strokeLinecap="round" />
            <circle cx="54" cy={data.phase === 'jump' ? 122 : 30} r="5" fill="var(--gold)" /><circle cx="186" cy={data.phase === 'jump' ? 122 : 30} r="5" fill="var(--gold)" />
        </svg>
        {data.phase === 'finished' ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'You tied!' : `${names} ${data.winners.length === 1 ? 'wins' : 'tie'}.`}</p>
            : !alive ? <p role="status">You missed a jump. Watch the others play!</p>
                : <><p className="jingle-signal" role="status">{jumped ? 'Jump locked!' : data.phase === 'jump' ? 'JUMP!' : 'Get ready...'}</p>
                    <button type="button" disabled={!canJump} onClick={() => { send({ turn: data.turn }); }}>Jump</button></>}
    </section>;
}

export const jingleJump: GamePlugin = {
    id: 'jingle-jump',
    name: 'Jingle Jump',
    previewPlayerCount: 4,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Jingle Jump needs 2 to 12 different players.');
        return { id: crypto.randomUUID(), gameId: 'jingle-jump', data: {
            order: [...ids], alive: [...ids], jumped: [], turn: 0, phase: 'ready', deadline: Date.now() + READY_MS, winners: []
        } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round);
        if (data.phase !== 'jump' || Date.now() >= data.deadline || !data.alive.includes(playerId) || data.jumped.includes(playerId)
            || typeof action !== 'object' || action === null || !('turn' in action) || action.turn !== data.turn) return null;
        return { round: { ...round, data: { ...data, jumped: [...data.jumped, playerId] } }, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.phase === 'finished' || now < data.deadline) return null;
        if (data.phase === 'ready') return { round: { ...round, data: { ...data, phase: 'jump', deadline: now + JUMP_MS } } };
        const alive = data.alive.filter((id) => data.jumped.includes(id));
        const finished = alive.length <= 1 || data.turn + 1 >= MAX_TURNS;
        const winners = finished ? alive.length ? alive : data.alive : [];
        const awards = finished ? Object.fromEntries(winners.map((id) => [id, winners.length === 1 ? 5 : 2])) : undefined;
        return { round: { ...round, data: { ...data, alive, jumped: [], turn: data.turn + 1,
            phase: finished ? 'finished' : 'ready', deadline: now + READY_MS, winners } }, ...(awards ? { awards } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = state(round);
        if (data.phase !== 'jump' || Date.now() >= data.deadline || !data.alive.includes(id) || data.jumped.includes(id)) return null;
        return { turn: data.turn };
    },
    PlayerView: JumpView
};
