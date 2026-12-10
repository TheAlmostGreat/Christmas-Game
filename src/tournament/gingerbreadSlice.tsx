import { useState } from 'react';
import { shufflePlayers } from './partyArt';
import PartyArena, { type ArenaPoint } from './PartyArena';
import { rankCompetitors } from './scoring';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/gingerbread-slice.css';

interface Point { x: number; y: number }
export interface SliceTeam {
    players: string[]; stage: number; ends: [ArenaPoint, ArenaPoint]; locked: string[];
    error: number; lastError: number | null;
}
export interface SliceState { teams: SliceTeam[]; finished: boolean; winners: number[] }

export const sliceShapes: ArenaPoint[][] = [
    [{ x: -1, z: -3 }, { x: 1, z: -3 }, { x: 1.5, z: -2 }, { x: 1, z: -1.5 },
        { x: 3, z: -2 }, { x: 3.5, z: -1 }, { x: 1.5, z: 0 }, { x: 2.5, z: 2.5 },
        { x: 1, z: 3 }, { x: 0, z: 1.5 }, { x: -1, z: 3 }, { x: -2.5, z: 2 },
        { x: -1.5, z: 0 }, { x: -3, z: 1 }, { x: -3.5, z: 0 }, { x: -1, z: -1.5 }, { x: -1.5, z: -2 }],
    [{ x: -3.5, z: -1 }, { x: -2, z: -2.5 }, { x: .5, z: -3 }, { x: 3, z: -1.5 },
        { x: 2.5, z: 0 }, { x: 3.5, z: 1 }, { x: 2, z: 2.5 }, { x: -1, z: 3 }, { x: -3, z: 1.5 }],
    [{ x: -1, z: -3 }, { x: 1.5, z: -3 }, { x: .5, z: -2 }, { x: 3, z: -.5 },
        { x: 3.5, z: 2 }, { x: 1, z: 3 }, { x: -2.5, z: 2.5 }, { x: -3, z: 0 }, { x: -1.5, z: -1.5 }]
];
const names = ['Dancing gingerbread', 'Festive steak', "Santa's sack"];
const state = (round: Round): SliceState => round.data as SliceState;
const initialEnds = (): [ArenaPoint, ArenaPoint] => [{ x: 0, z: -4 }, { x: 0, z: 4 }];
const owner = (team: SliceTeam, slot: number): string => team.players[(team.stage * 2 + slot) % team.players.length]!;

function signedArea(points: ArenaPoint[]): number {
    return points.reduce((sum, p, i) => {
        const next = points[(i + 1) % points.length]!;
        return sum + p.x * next.z - next.x * p.z;
    }, 0) / 2;
}

export function endpointError(shape: ArenaPoint[], a: ArenaPoint, b: ArenaPoint): number {
    const side = (p: ArenaPoint): number => (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);
    const clipped: ArenaPoint[] = [];
    for (let i = 0; i < shape.length; i++) {
        const p = shape[i]!, q = shape[(i + 1) % shape.length]!, dp = side(p), dq = side(q);
        if (dp <= 0) clipped.push(p);
        if ((dp < 0 && dq > 0) || (dp > 0 && dq < 0)) {
            const t = dp / (dp - dq);
            clipped.push({ x: p.x + t * (q.x - p.x), z: p.z + t * (q.z - p.z) });
        }
    }
    return Math.round(Math.abs(Math.abs(signedArea(clipped)) / Math.abs(signedArea(shape)) - .5) * 20000) / 100;
}

/** Retained area helper for rectangular cut comparisons. */
export function sliceError(shape: Point[], top: number, bottom: number): number {
    return endpointError(shape.map((p) => ({ x: p.x, z: p.y })), { x: top, z: 0 }, { x: bottom, z: 100 });
}

function SliceView({ round, playerId, players, send }: PlayerGameProps): React.ReactNode {
    const data = state(round), index = data.teams.findIndex((team) => team.players.includes(playerId));
    const [soloSlot, setSoloSlot] = useState<0 | 1>(0);
    if (index < 0) return <p>This contest is underway. You can play in the next game.</p>;
    const team = data.teams[index]!;
    const slot = team.players.length === 1 ? soloSlot : owner(team, 0) === playerId ? 0 : owner(team, 1) === playerId ? 1 : -1;
    const active = !data.finished && team.stage < 3 && slot >= 0 && !team.locked.includes(playerId);
    const name = (id: string): string => players?.find((p) => p.id === id)?.name ?? 'Player';
    const actors = data.teams.flatMap((item, teamIndex) => item.players.map((id, i) => {
        const endpoint = item.players.length === 1 && id === playerId ? item.ends[soloSlot] : owner(item, 0) === id ? item.ends[0] : owner(item, 1) === id ? item.ends[1] : { x: -4, z: -3 + i };
        return { id, x: endpoint.x + (teamIndex === 0 ? -6 : 6), z: endpoint.z, label: name(id) };
    }));
    return <section className="slice-game">
        <p><strong>{names[Math.min(team.stage, 2)]} · Cut {Math.min(team.stage + 1, 3)}/3 · Difference {team.error.toFixed(2)}</strong></p>
        <p>Walk your character around the shape to drag your end of the cutting line. Coordinate with your partner, then both lock the line. The most even three cuts win.</p>
        <PartyArena players={players} playerId={playerId} actors={actors} size={12} label="Two 3D cutting tables with partner-held cutting lines"
            polygons={data.teams.map((item, i) => ({ id: `shape-${i}`, points: sliceShapes[Math.min(item.stage, 2)]!.map((p) => ({ x: p.x + (i === 0 ? -6 : 6), z: p.z })), color: i === 0 ? '#6B3E26' : '#D7263D', height: .7 }))}
            lines={data.teams.map((item, i) => ({ id: `cut-${i}`, from: { x: item.ends[0].x + (i === 0 ? -6 : 6), z: item.ends[0].z }, to: { x: item.ends[1].x + (i === 0 ? -6 : 6), z: item.ends[1].z }, y: .95 }))}
            {...(active ? { onMove: (p: ArenaPoint) => { send({ stage: team.stage, type: 'move', slot, x: p.x - (index === 0 ? -6 : 6), z: p.z }); } } : {})} />
        {data.finished ? <p role="status">{data.winners.includes(index) ? 'Your team wins!' : 'The other team wins!'}</p>
            : team.stage === 3 ? <p role="status">Your cuts are complete. Waiting for the other team.</p>
                : slot < 0 ? <p role="status">This cut is held by {name(owner(team, 0))} and {name(owner(team, 1))}. You will rotate in for a later cut.</p>
                    : <button type="button" disabled={!active} onClick={() => { send({ stage: team.stage, type: 'lock' }); }}>Lock cutting line</button>}
        {team.players.length === 1 && !data.finished && <button type="button" className="secondary" disabled={!active}
            onClick={() => { setSoloSlot(soloSlot === 0 ? 1 : 0); }}>Hold the other endpoint</button>}
        {team.lastError !== null && <p>Last cut difference: {team.lastError.toFixed(2)}%</p>}
    </section>;
}

export const gingerbreadSlice: GamePlugin = {
    id: 'gingerbread-slice', name: 'Gingerbread Slice', mode: 'Teams', previewPlayerCount: 4,
    createRound: (ids, sides) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Gingerbread Slice needs 2 to 12 different players.');
        const order = shufflePlayers(ids);
        const teams = [0, 1].map((i): SliceTeam => ({ players: sides?.[i] ?? order.filter((_, j) => j % 2 === i), stage: 0, ends: initialEnds(), locked: [], error: 0, lastError: null }));
        return { id: crypto.randomUUID(), gameId: 'gingerbread-slice', data: { teams, finished: false, winners: [] } };
    },
    addPlayer: (round) => round,
    play: (round, id, action) => {
        const data = state(round), index = data.teams.findIndex((team) => team.players.includes(id));
        if (index < 0 || data.finished || typeof action !== 'object' || action === null || !('stage' in action) || !('type' in action)) return null;
        const team = data.teams[index]!;
        if (team.stage >= 3 || action.stage !== team.stage || ![owner(team, 0), owner(team, 1)].includes(id) || team.locked.includes(id)) return null;
        let updated: SliceTeam;
        if (action.type === 'move') {
            if (!('slot' in action) || (action.slot !== 0 && action.slot !== 1) || owner(team, action.slot) !== id
                || !('x' in action) || !('z' in action) || typeof action.x !== 'number' || typeof action.z !== 'number'
                || !Number.isFinite(action.x) || !Number.isFinite(action.z) || Math.abs(action.x) > 4.5 || Math.abs(action.z) > 4.5
                || Math.hypot(action.x, action.z) < 3.8) return null;
            const other = team.ends[1 - action.slot]!;
            if (Math.hypot(action.x - other.x, action.z - other.z) < 4) return null;
            const ends: [ArenaPoint, ArenaPoint] = [...team.ends];
            ends[action.slot] = { x: action.x, z: action.z };
            updated = { ...team, ends };
        } else if (action.type === 'lock') {
            const locked = [...team.locked, id], holders = new Set([owner(team, 0), owner(team, 1)]);
            if ([...holders].every((holder) => locked.includes(holder))) {
                const error = endpointError(sliceShapes[team.stage]!, team.ends[0], team.ends[1]);
                updated = { ...team, stage: team.stage + 1, ends: initialEnds(), locked: [], error: team.error + error, lastError: error };
            } else updated = { ...team, locked };
        } else return null;
        const teams = data.teams.map((item, i) => i === index ? updated : item), finished = teams.every((item) => item.stage === 3);
        const best = Math.min(...teams.map((item) => item.error));
        const winners = finished ? teams.flatMap((item, i) => Math.abs(item.error - best) < .001 ? [i] : []) : [];
        const awards = finished ? Object.fromEntries(winners.flatMap((i) => teams[i]!.players.map((player) => [player, winners.length === 1 ? 5 : 2]))) : undefined;
        const placements = finished ? rankCompetitors(teams.map((item) => ({ players: item.players, value: -Math.round(item.error * 1000) }))) : undefined;
        return { round: { ...round, data: { teams, finished, winners } }, points: 0, ...(awards ? { awards, placements } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = state(round), team = data.teams.find((item) => item.players.includes(id));
        if (!team || data.finished || team.stage === 3 || team.locked.includes(id) || ![owner(team, 0), owner(team, 1)].includes(id)) return null;
        return { stage: team.stage, type: 'lock' };
    },
    PlayerView: SliceView
};
