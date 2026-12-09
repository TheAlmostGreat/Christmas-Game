import { useState } from 'react';
import { shufflePlayers } from './partyArt';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/gingerbread-slice.css';

interface Point { x: number; y: number }
interface SliceTeam { players: string[]; cuts: number[]; error: number }
interface SliceState { teams: SliceTeam[]; finished: boolean; winners: number[] }

const shapes: Point[][] = [
    [{ x: 10, y: 10 }, { x: 90, y: 10 }, { x: 90, y: 90 }, { x: 10, y: 90 }],
    [{ x: 28, y: 10 }, { x: 80, y: 10 }, { x: 90, y: 42 }, { x: 75, y: 90 }, { x: 20, y: 90 }, { x: 10, y: 42 }],
    [{ x: 10, y: 10 }, { x: 55, y: 10 }, { x: 90, y: 35 }, { x: 85, y: 90 }, { x: 15, y: 90 }]
];
const state = (round: Round): SliceState => round.data as SliceState;

function area(points: Point[]): number {
    return Math.abs(points.reduce((sum, p, i) => {
        const next = points[(i + 1) % points.length]!;
        return sum + p.x * next.y - next.x * p.y;
    }, 0)) / 2;
}

/** Area to the left of the line joining the top and bottom edge positions. */
export function sliceError(shape: Point[], top: number, bottom: number): number {
    const side = (p: Point): number => p.x - (top + (bottom - top) * p.y / 100);
    const clipped: Point[] = [];
    for (let i = 0; i < shape.length; i++) {
        const a = shape[i]!, b = shape[(i + 1) % shape.length]!, da = side(a), db = side(b);
        if (da <= 0) clipped.push(a);
        if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
            const t = da / (da - db);
            clipped.push({ x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y) });
        }
    }
    return Math.round(Math.abs(area(clipped) / area(shape) - .5) * 20000) / 100;
}

function SliceView({ round, playerId, players, send }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const [position, setPosition] = useState(50);
    const index = data.teams.findIndex((team) => team.players.includes(playerId));
    if (index < 0) return <p>This contest is underway. You can play in the next game.</p>;
    const team = data.teams[index]!, other = data.teams[1 - index]!;
    const step = team.cuts.length, active = !data.finished && step < 6 && team.players[step % team.players.length] === playerId;
    const shape = shapes[Math.min(Math.floor(step / 2), 2)]!;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const top = step % 2 ? team.cuts[step - 1]! : position;
    const bottom = step % 2 ? position : top;
    return <section className="slice-game">
        <p>Work together to divide three gingerbread shapes into equal halves. Teammates take turns choosing the top and bottom of each cut. The team with the lowest total difference wins 5 points each; ties earn 2.</p>
        <p><strong>Your team: {Math.floor(step / 2)} / 3 cut · Other team: {Math.floor(other.cuts.length / 2)} / 3 cut</strong></p>
        <p>Your team: {team.players.map(name).join(', ')}<br />Other team: {other.players.map(name).join(', ')}</p>
        <svg className="slice-board" viewBox="0 0 100 100" role="img" aria-label="Gingerbread shape and proposed cut">
            <polygon points={shape.map((p) => `${p.x},${p.y}`).join(' ')} fill="var(--cocoa)" stroke="var(--ink)" strokeWidth="2" strokeLinejoin="round" />
            <line x1={top} y1="0" x2={bottom} y2="100" stroke="var(--snow)" strokeWidth="2" strokeDasharray="3 2" />
        </svg>
        {data.finished ? <p role="status">{data.winners.includes(index) ? data.winners.length === 1 ? 'Your team wins!' : 'Your teams tied!' : 'The other team wins!'}
            {' '}Your total difference: {team.error.toFixed(2)}; other team: {other.error.toFixed(2)}.</p>
            : step === 6 ? <p role="status">Your team has finished. Waiting for the other team.</p>
                : !active ? <p role="status">Waiting for {name(team.players[step % team.players.length]!)} to choose the {step % 2 ? 'bottom' : 'top'} of the cut.</p>
                    : <>
                        <label className="slice-control">Choose the {step % 2 ? 'bottom' : 'top'} of cut {Math.floor(step / 2) + 1}: {position}
                            <input type="range" min="0" max="100" step="1" value={position} onChange={(event) => { setPosition(Number(event.target.value)); }} />
                        </label>
                        <button type="button" onClick={() => { send({ step, position }); }}>Lock {step % 2 ? 'bottom' : 'top'}</button>
                    </>}
    </section>;
}

export const gingerbreadSlice: GamePlugin = {
    id: 'gingerbread-slice',
    name: 'Gingerbread Slice',
    mode: 'Teams',
    previewPlayerCount: 4,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Gingerbread Slice needs 2 to 12 different players.');
        const order = shufflePlayers(ids);
        const teams: SliceTeam[] = [
            { players: order.filter((_, i) => i % 2 === 0), cuts: [], error: 0 },
            { players: order.filter((_, i) => i % 2 === 1), cuts: [], error: 0 }
        ];
        return { id: crypto.randomUUID(), gameId: 'gingerbread-slice', data: { teams, finished: false, winners: [] } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round);
        const index = data.teams.findIndex((team) => team.players.includes(playerId));
        if (index < 0 || data.finished || typeof action !== 'object' || action === null
            || !('step' in action) || !('position' in action) || typeof action.position !== 'number'
            || !Number.isInteger(action.position) || action.position < 0 || action.position > 100) return null;
        const team = data.teams[index]!, step = team.cuts.length;
        if (step >= 6 || action.step !== step || team.players[step % team.players.length] !== playerId) return null;
        const cuts = [...team.cuts, action.position];
        const error = team.error + (step % 2 ? sliceError(shapes[Math.floor(step / 2)]!, cuts[step - 1]!, cuts[step]!) : 0);
        const teams = data.teams.map((item, i) => i === index ? { ...item, cuts, error: Math.round(error * 100) / 100 } : item);
        const finished = teams.every((item) => item.cuts.length === 6);
        const best = Math.min(...teams.map((item) => item.error));
        const winners = finished ? teams.flatMap((item, i) => item.error === best ? [i] : []) : [];
        const awards = finished ? Object.fromEntries(winners.flatMap((i) => teams[i]!.players.map((id) => [id, winners.length === 1 ? 5 : 2]))) : undefined;
        return { round: { ...round, data: { teams, finished, winners } }, points: 0, ...(awards ? { awards } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = state(round), team = data.teams.find((item) => item.players.includes(id));
        if (!team || data.finished || team.cuts.length >= 6 || team.players[team.cuts.length % team.players.length] !== id) return null;
        return { step: team.cuts.length, position: 45 + Math.floor(Math.random() * 11) };
    },
    PlayerView: SliceView
};
