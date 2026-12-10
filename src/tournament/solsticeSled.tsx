import { useEffect, useState } from 'react';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import PartyArena, { type ArenaActor, type ArenaProp } from './PartyArena';
import { rankCompetitors } from './scoring';
import type { Placements } from './types';
import '../styles/solstice-sled.css';

export const SLED_FINISH = 100;
export const SLED_TURN_MS = 9_000;
export const SLED_MAX_TURNS = 20;
export const SLED_RAMPS = [
    { at: 15, lane: 0 }, { at: 25, lane: 2 }, { at: 38, lane: 1 },
    { at: 52, lane: 2 }, { at: 66, lane: 0 }, { at: 79, lane: 1 }, { at: 91, lane: 2 }
] as const;

type Lane = 0 | 1 | 2;
interface Move { turn: number; lane: Lane; stunt: boolean }
interface Racer { lane: Lane; distance: number; finish: number | null; note: string }
export interface SledState {
    order: string[];
    racers: Record<string, Racer>;
    moves: Record<string, Move>;
    turn: number;
    deadline: number;
    finished: boolean;
    ranking: string[];
}
export const sledState = (round: Round): SledState => round.data as SledState;

function create(ids: string[]): Round {
    if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Solstice Sled needs 2 to 12 different players.');
    return { id: crypto.randomUUID(), gameId: 'solstice-sled', data: {
        order: [...ids], racers: Object.fromEntries(ids.map((id, i) => [id, { lane: (i % 3) as Lane, distance: 0, finish: null, note: 'Ready to race' }])),
        moves: {}, turn: 0, deadline: Date.now() + SLED_TURN_MS, finished: false, ranking: []
    } satisfies SledState };
}

function resolve(data: SledState, now: number): { data: SledState; awards?: Record<string, number>; placements?: Placements } {
    const racers: Record<string, Racer> = Object.fromEntries(data.order.map((id) => [id, { ...data.racers[id]! }]));
    const advances: Record<string, number> = {};
    const notes: Record<string, string[]> = {};
    for (const id of data.order) {
        const racer = racers[id]!;
        if (racer.finish !== null) continue;
        const move = data.moves[id];
        racer.lane = move?.lane ?? racer.lane;
        let advance = move ? 10 : 6;
        notes[id] = [move ? 'Sledding' : 'Coasted (no choice)'];
        if (move?.stunt) {
            const ramp = SLED_RAMPS.some((item) => item.lane === racer.lane && item.at > racer.distance && item.at <= racer.distance + advance);
            advance += ramp ? 4 : -3;
            notes[id].push(ramp ? 'Ramp stunt +4' : 'Missed ramp −3');
        }
        advances[id] = advance;
    }
    const bumped = new Set<string>();
    for (let i = 0; i < data.order.length; i++) for (let j = i + 1; j < data.order.length; j++) {
        const a = data.order[i]!, b = data.order[j]!;
        if (advances[a] === undefined || advances[b] === undefined || racers[a]!.lane !== racers[b]!.lane) continue;
        const aStart = racers[a]!.distance, bStart = racers[b]!.distance;
        const aEnd = aStart + advances[a], bEnd = bStart + advances[b];
        // Sleds sharing a lane bump when their paths pass or end close together.
        if (Math.abs(aEnd - bEnd) <= 2 || (aStart - bStart) * (aEnd - bEnd) < 0) { bumped.add(a); bumped.add(b); }
    }
    for (const id of Object.keys(advances)) {
        const racer = racers[id]!;
        const advance = advances[id]! - (bumped.has(id) ? 2 : 0);
        if (bumped.has(id)) notes[id]!.push('Bumped −2');
        const start = racer.distance;
        if (start + advance >= SLED_FINISH) {
            racer.finish = data.turn + (SLED_FINISH - start) / advance;
            racer.distance = SLED_FINISH;
            notes[id]!.push('Finished!');
        } else racer.distance = start + advance;
        racer.note = notes[id]!.join(' · ');
    }
    const finished = data.turn + 1 >= SLED_MAX_TURNS || data.order.every((id) => racers[id]!.finish !== null);
    const ranking = finished ? [...data.order].sort((a, b) => {
        const x = racers[a]!, y = racers[b]!;
        if (x.finish !== null && y.finish !== null) return x.finish - y.finish;
        if (x.finish !== null) return -1;
        if (y.finish !== null) return 1;
        return y.distance - x.distance;
    }) : [];
    const next: SledState = { ...data, racers, moves: {}, turn: data.turn + 1, deadline: now + SLED_TURN_MS, finished, ranking };
    if (!finished) return { data: next };
    const awards = Object.fromEntries(ranking.map((id) => {
        const racer = racers[id]!;
        const rank = 1 + ranking.filter((other) => {
            const p = racers[other]!;
            return racer.finish !== null ? p.finish !== null && p.finish < racer.finish
                : p.finish !== null || p.distance > racer.distance;
        }).length;
        return [id, rank === 1 ? 5 : rank === 2 ? 3 : rank === 3 ? 2 : 1];
    }));
    const placements = rankCompetitors(data.order.map((id) => ({ players: [id],
        value: racers[id]!.finish === null ? racers[id]!.distance : SLED_FINISH + SLED_MAX_TURNS - racers[id]!.finish })));
    return { data: next, awards, placements };
}

const laneName = ['left', 'middle', 'right'];
const sledColors = [
    { background: 'var(--candy)', text: 'var(--snow)' },
    { background: 'var(--pine)', text: 'var(--snow)' },
    { background: 'var(--gold)', text: 'var(--ink)' },
    { background: 'var(--ice)', text: 'var(--ink)' }
] as const;

export function sledArenaPositions(data: SledState, playerId: string, lane: Lane, canPlay: boolean): ArenaActor[] {
    return data.order.map((id, i) => {
        const racer = data.racers[id]!, chosen = id === playerId && canPlay ? lane : data.moves[id]?.lane ?? racer.lane;
        const nearby = (other: string): boolean => {
            const otherRacer = data.racers[other]!;
            const otherLane = other === playerId && canPlay ? lane : data.moves[other]?.lane ?? otherRacer.lane;
            return otherLane === chosen && Math.abs(otherRacer.distance - racer.distance) < 3;
        };
        const index = data.order.slice(0, i).filter(nearby).length;
        const count = data.order.filter(nearby).length;
        const columns = Math.min(3, count), rows = Math.ceil(count / columns);
        return { id, x: (chosen - 1) * 3 + (index % columns - (columns - 1) / 2),
            z: 6 - racer.distance * .12 + (Math.floor(index / columns) - (rows - 1) / 2) * 1.15,
            y: .25, label: `Sled ${i + 1}` };
    });
}

function SledControls({ data, me, playerId, players, send }: { data: SledState; me: Racer; playerId: string; players: PlayerGameProps['players']; send: (action: unknown) => void }): React.ReactNode {
    const [lane, setLane] = useState<Lane>(me.lane);
    const [stunt, setStunt] = useState(false);
    const locked = Object.hasOwn(data.moves, playerId), canPlay = !data.finished && me.finish === null && !locked;
    const nearby = SLED_RAMPS.filter((ramp) => ramp.at > me.distance && ramp.at <= me.distance + 10);
    const laneX = (value: number): number => (value - 1) * 3;
    const zAt = (distance: number): number => 6 - distance * .12;
    const racers = sledArenaPositions(data, playerId, lane, canPlay);
    const props: ArenaProp[] = [
        ...SLED_RAMPS.map((ramp) => ({ id: `ramp-${ramp.at}`, kind: 'ramp' as const, x: laneX(ramp.lane), z: zAt(ramp.at), width: 1.4, depth: .8, height: .35, color: '#f2b134' })),
        ...racers.map((racer) => ({ id: `sled-${racer.id}`, kind: 'box' as const, x: racer.x, z: racer.z, width: .9, depth: 1.2, height: .25, color: '#c83040' })),
        { id: 'finish-left', kind: 'pole', x: -5, z: -6, height: 2, color: '#d52e42' },
        { id: 'finish-right', kind: 'pole', x: 5, z: -6, height: 2, color: '#d52e42' }
    ];
    return <>
        <PartyArena players={players} label="Solstice Sled course: move left or right to choose your lane."
            size={8} playerId={playerId} actors={racers} props={props}
            lines={[-1.5, 1.5].map((x) => ({ id: `divider-${x}`, from: { x, z: -6 }, to: { x, z: 6 }, y: .05, color: '#ffffff' }))}
            onMove={canPlay ? (point) => {
                const actor = racers.find((racer) => racer.id === playerId)!;
                const dx = point.x - actor.x;
                let next = Math.max(0, Math.min(2, Math.round(point.x / 3 + 1)));
                if (next === lane && Math.abs(Math.abs(dx) - .5) < .01 && Math.abs(point.z - actor.z) < .01) next += Math.sign(dx);
                next = Math.max(0, Math.min(2, next, me.lane + 1));
                next = Math.max(me.lane - 1, next);
                setLane(next as Lane);
            } : undefined} />
        <p>Ramps within the next 10: {nearby.length ? nearby.map((r) => `${r.at}, ${laneName[r.lane]}`).join('; ') : 'none'}.</p>
        <p>Selected lane: {laneName[lane]}. Move left or right in the arena (at most one lane per leg).</p>
        <fieldset disabled={!canPlay}><legend>Stunt</legend><div className="sled-options"><button type="button" aria-pressed={!stunt} onClick={() => { setStunt(false); }}>Stay low</button><button type="button" aria-pressed={stunt} onClick={() => { setStunt(true); }}>Try stunt</button></div></fieldset>
        <button className="sled-lock" type="button" disabled={!canPlay} onClick={() => { send({ turn: data.turn, lane, stunt }); }}>Lock choice</button>
        {locked && <p role="status">Choice locked. Waiting for the other sleds or the clock.</p>}
    </>;
}

function SledView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = sledState(round), me = Object.hasOwn(data.racers, playerId) ? data.racers[playerId] : undefined;
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => { const timer = window.setInterval(() => { setNow(Date.now()); }, 250); return () => { clearInterval(timer); }; }, []);
    if (!me) return <p>This race is underway. You can join the next game.</p>;
    const name = (id: string): string => players?.find((p) => p.id === id)?.name ?? `Sled ${data.order.indexOf(id) + 1}`;
    const ordered = data.finished ? data.ranking : [...data.order].sort((a, b) => {
        const x = data.racers[a]!, y = data.racers[b]!;
        return x.finish !== null ? y.finish !== null ? x.finish - y.finish : -1 : y.finish !== null ? 1 : y.distance - x.distance;
    });
    return <section className="solstice-sled">
        <h3>Solstice Sled</h3>
        <p>Race down the snow and into the lantern-lit sky! Choose a lane and lock each leg. A stunt crossing a ramp in your lane gains 4; without a ramp it loses 3. Sleds meeting in the same lane bump and lose 2.</p>
        <p><strong>{data.finished ? 'Race complete' : `Leg ${data.turn + 1} · ${Math.max(0, Math.ceil((data.deadline + hostClockOffset - now) / 1000))}s`}</strong></p>
        <div className="sled-layout"><div>
            <p>You are sled {data.order.indexOf(playerId) + 1}, at {me.distance}/{SLED_FINISH}, {laneName[me.lane]} lane. {me.note}.</p>
            <SledControls key={data.turn} players={players} data={data} me={me} playerId={playerId} send={send} />
            {me.finish !== null && !data.finished && <p role="status">You crossed the finish! Waiting for the other sleds.</p>}
        </div></div>
        <p>Sleds are spaced apart when crowded; see standings for exact distances.</p>
        <h4>Standings</h4><ol className="sled-standings">{ordered.map((id) => { const i = data.order.indexOf(id), color = sledColors[i % sledColors.length]!; return <li key={id}><span className="sled-number" style={{ backgroundColor: color.background, color: color.text }}>{i + 1}</span> {name(id)}{id === playerId ? ' (you)' : ''}: {data.racers[id]!.distance}/{SLED_FINISH}{data.racers[id]!.finish !== null ? ' · finished' : ''} — {data.racers[id]!.note}</li>; })}</ol>
        <p>A missing choice coasts 6. The race ends when everyone finishes or after {SLED_MAX_TURNS} legs.</p>
    </section>;
}

export const solsticeSled: GamePlugin = {
    id: 'solstice-sled', name: 'Solstice Sled', previewPlayerCount: 6,
    createRound: create, createPreviewRound: create, addPlayer: (round) => round,
    play: (round, id, action) => {
        const data = sledState(round), racer = Object.hasOwn(data.racers, id) ? data.racers[id] : undefined;
        if (data.finished || Date.now() >= data.deadline || racer?.finish !== null || Object.hasOwn(data.moves, id)
            || typeof action !== 'object' || action === null || !('turn' in action) || action.turn !== data.turn
            || !('lane' in action) || typeof action.lane !== 'number' || !Number.isInteger(action.lane) || action.lane < 0 || action.lane > 2 || Math.abs(action.lane - racer.lane) > 1
            || !('stunt' in action) || typeof action.stunt !== 'boolean') return null;
        const move: Move = { turn: data.turn, lane: action.lane as Lane, stunt: action.stunt };
        return { round: { ...round, data: { ...data, moves: { ...data.moves, [id]: move } } }, points: 0 };
    },
    tick: (round, now) => {
        const data = sledState(round);
        if (data.finished || (now < data.deadline && !data.order.every((id) => data.racers[id]!.finish !== null || Object.hasOwn(data.moves, id)))) return null;
        const result = resolve(data, now);
        return { round: { ...round, data: result.data }, ...(result.awards ? { awards: result.awards, placements: result.placements } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = sledState(round), racer = data.racers[id];
        if (data.finished || racer?.finish !== null || Object.hasOwn(data.moves, id)) return null;
        const ramp = SLED_RAMPS.find((item) => item.at > racer.distance && item.at <= racer.distance + 10 && Math.abs(item.lane - racer.lane) <= 1);
        const lanes = ([0, 1, 2] as Lane[]).filter((lane) => Math.abs(lane - racer.lane) <= 1);
        const lane = ramp?.lane ?? lanes.sort((a, b) => data.order.filter((other) => other !== id && data.racers[other]!.finish === null && data.racers[other]!.lane === a && Math.abs(data.racers[other]!.distance - racer.distance) < 4).length - data.order.filter((other) => other !== id && data.racers[other]!.finish === null && data.racers[other]!.lane === b && Math.abs(data.racers[other]!.distance - racer.distance) < 4).length)[0]!;
        return { turn: data.turn, lane, stunt: !!ramp };
    },
    PlayerView: SledView
};
