import { useEffect, useState } from 'react';
import type { GamePlugin, PlayerGameProps, Round } from './types';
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

function resolve(data: SledState, now: number): { data: SledState; awards?: Record<string, number> } {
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
    return { data: next, awards };
}

const laneName = ['left', 'middle', 'right'];
const sledColors = [
    { background: 'var(--candy)', text: 'var(--snow)' },
    { background: 'var(--pine)', text: 'var(--snow)' },
    { background: 'var(--gold)', text: 'var(--ink)' },
    { background: 'var(--ice)', text: 'var(--ink)' }
] as const;

function markerPositions(data: SledState): Record<string, { x: number; y: number }> {
    const positions: Record<string, { x: number; y: number }> = {};
    for (const id of data.order) {
        const racer = data.racers[id]!;
        const center = 110 + racer.lane * 70;
        const target = 490 - racer.distance * 4.3;
        const candidates = Array.from({ length: 40 }, (_, i) => i === 0 ? 0 : (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 23);
        const spots = candidates.flatMap((offset) => [-23, 0, 23].map((dx) => ({ x: center + dx, y: Math.min(490, Math.max(70, target + offset)) })));
        positions[id] = spots.find((spot) => Object.values(positions).every((other) => Math.hypot(spot.x - other.x, spot.y - other.y) >= 22)) ?? spots[0]!;
    }
    return positions;
}

function Course({ data, playerId }: { data: SledState; playerId: string }): React.ReactNode {
    const y = (distance: number): number => 490 - distance * 4.3;
    const positions = markerPositions(data);
    return <svg className="sled-course" viewBox="0 0 360 520" role="img" aria-label="Race map: snowy mountain below, night sky above; sled numbers match the standings">
        <rect width="360" height="520" fill="var(--ice)" />
        <rect width="360" height="275" fill="var(--night)" />
        <path d="M0 275 Q60 235 120 275 T240 275 T360 275 V320 H0Z" fill="var(--ice)" />
        <path d="M0 510 L80 320 L130 402 L230 300 L360 500Z" fill="var(--snow)" />
        {[ [25,40], [65,110], [302,55], [331,180], [40,210], [275,140] ].map(([x, yy], i) => <g key={i} stroke="var(--gold)" strokeWidth="3"><path d={`M${x} ${yy! - 5}v10 M${x! - 5} ${yy}h10`} /></g>)}
        {[95, 155, 215].map((yy) => <g key={yy} stroke="var(--ink)" strokeWidth="3" fill="var(--gold)"><path d={`M49 ${yy - 12}v8 M311 ${yy - 12}v8`} /><rect x="43" y={yy - 4} width="12" height="16" rx="3" /><rect x="305" y={yy - 4} width="12" height="16" rx="3" /></g>)}
        <path d="M76 500 V48 Q180 25 284 48 V500Z" fill="var(--snow)" stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" />
        <path d="M145 490 V50 M215 490 V50" stroke="var(--ice)" strokeWidth="3" strokeDasharray="8 8" />
        <path d="M76 275 H284" stroke="var(--pine)" strokeWidth="3" strokeDasharray="4 5" />
        <text x="8" y="267" fill="var(--snow)" fontSize="12">NIGHT</text><text x="8" y="295" fill="var(--ink)" fontSize="12">SNOW</text>
        <path d="M76 60 H284" stroke="var(--candy)" strokeWidth="6" strokeDasharray="12 7" /><text x="126" y="35" fill="var(--snow)" fontSize="15" fontWeight="bold">FINISH</text>
        {SLED_RAMPS.map((ramp) => <g key={ramp.at} transform={`translate(${110 + ramp.lane * 70} ${y(ramp.at)})`}><path d="M-20 8 L0 -10 L20 8Z" fill="var(--gold)" stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round" /></g>)}
        {data.order.map((id, i) => { const spot = positions[id]!, color = sledColors[i % sledColors.length]!; return <g key={id} transform={`translate(${spot.x} ${spot.y})`}>
            <circle r="10" fill={color.background} stroke="var(--ink)" strokeWidth="2" />
            {id === playerId && <circle r="12" fill="none" stroke="var(--gold)" strokeWidth="2" />}
            <text textAnchor="middle" y="4" fontSize="11" fontWeight="bold" fill={color.text}>{i + 1}</text></g>; })}
    </svg>;
}

function SledControls({ data, me, playerId, send }: { data: SledState; me: Racer; playerId: string; send: (action: unknown) => void }): React.ReactNode {
    const [lane, setLane] = useState<Lane>(me.lane);
    const [stunt, setStunt] = useState(false);
    const locked = Object.hasOwn(data.moves, playerId), canPlay = !data.finished && me.finish === null && !locked;
    const nearby = SLED_RAMPS.filter((ramp) => ramp.at > me.distance && ramp.at <= me.distance + 10);
    return <>
        <p>Ramps within the next 10: {nearby.length ? nearby.map((r) => `${r.at}, ${laneName[r.lane]}`).join('; ') : 'none'}.</p>
        <fieldset disabled={!canPlay}><legend>Choose a lane (move at most one)</legend><div className="sled-options">{([0, 1, 2] as Lane[]).map((value) => <button type="button" key={value} aria-pressed={lane === value} disabled={Math.abs(value - me.lane) > 1} onClick={() => { setLane(value); }}>{laneName[value]}</button>)}</div></fieldset>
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
        <div className="sled-layout"><Course data={data} playerId={playerId} /><div>
            <p>You are sled {data.order.indexOf(playerId) + 1}, at {me.distance}/{SLED_FINISH}, {laneName[me.lane]} lane. {me.note}.</p>
            {!data.finished && me.finish === null && <SledControls key={data.turn} data={data} me={me} playerId={playerId} send={send} />}
            {me.finish !== null && !data.finished && <p role="status">You crossed the finish! Waiting for the other sleds.</p>}
        </div></div>
        <p>Map markers are spaced apart when crowded; see standings for exact distances.</p>
        <h4>Standings</h4><ol className="sled-standings">{ordered.map((id) => { const i = data.order.indexOf(id), color = sledColors[i % sledColors.length]!; return <li key={id}><span className="sled-number" style={{ backgroundColor: color.background, color: color.text }}>{i + 1}</span> {name(id)}{id === playerId ? ' (you)' : ''}: {data.racers[id]!.distance}/{SLED_FINISH}{data.racers[id]!.finish !== null ? ' · finished' : ''} — {data.racers[id]!.note}</li>; })}</ol>
        <p>First earns 5 points, second 3, third 2, others 1; tied places share points. A missing choice coasts 6. The race ends when everyone finishes or after {SLED_MAX_TURNS} legs.</p>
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
        return { round: { ...round, data: result.data }, ...(result.awards ? { awards: result.awards } : {}) };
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
