import { useEffect, useRef, useState } from 'react';
import { AvatarPortrait, avatarPortraitSource } from './AvatarPortrait';
import { shufflePlayers } from './partyArt';
import { rankCompetitors } from './scoring';
import type { AvatarId } from './avatars';
import type { GamePlugin, Placements, PlayerGameProps, Round } from './types';
import '../styles/penguin-whack.css';

export const GRID = 6;
export const CELLS = GRID * GRID;
export const READY_MS = 3_000;
export const ROUND_MS = 45_000;

/** How long each target type stays up and can be hit, in milliseconds. */
export const PENGUIN_VISIBLE_MS = 500;

export const PORTRAIT_VISIBLE_MS = 750;

/**
 * Return the display duration for a target type.
 * @param kind - The target type.
 * @returns The duration in milliseconds.
 */
export function visibleMs(kind: Spawn['kind']): number {
    return kind === 'penguin' ? PENGUIN_VISIBLE_MS : PORTRAIT_VISIBLE_MS;
}

/** Small allowance for a swing that lands while the target is sinking. */
export const HIT_GRACE_MS = 60;
export const SWING_COOLDOWN_MS = 250;
/** Swings may be time-stamped this far before the host receives them, compensating for network delay. */
export const LATENCY_ALLOWANCE_MS = 500;
const SWING_KEEP_MS = 1_000;
const CLAIM_KEEP_MS = 1_500;
const CELL_REST_MS = 200;
const RING_MS = 650;
const BONK_MS = 380;

export const PLAYER_COLORS = ['#D7263D', '#1F7A4D', '#F2B134', '#3A86FF', '#8338EC', '#FF6B35', '#06A77D', '#FF4FA3', '#6B3E26', '#00B4D8', '#9B5DE5', '#4A4E69'];

export type SwingResult = 'penguin' | 'portrait' | 'miss' | 'taken';
export interface Swing { n: number; p: string; cell: number; at: number; r: SwingResult }
export interface Spawn {
    /** Milliseconds after the round starts. */
    at: number;
    cell: number;
    kind: 'penguin' | 'portrait';
    /** Index into the player order for portraits; -1 for penguins. */
    target: number;
}
export interface WhackState {
    order: string[];
    seed: string;
    startsAt: number;
    endsAt: number;
    scores: Record<string, number>;
    penguins: Record<string, number>;
    portraits: Record<string, number>;
    /** Recently claimed spawns by schedule index; older claims are pruned once they can no longer be hit. */
    claims: Record<string, { p: string; at: number }>;
    swings: Swing[];
    lastSwing: Record<string, number>;
    swingSeq: number;
    finished: boolean;
    winners: string[];
}

const state = (round: Round): WhackState => round.data as WhackState;

/** Average penguins and portraits per second; both grow with the number of players. */
export const penguinRate = (players: number): number => 0.6 + 0.3 * players;
export const portraitRate = (players: number): number => 0.3 + 0.15 * players;

function hashSeed(seed: string): number {
    let hash = 2166136261;
    for (let index = 0; index < seed.length; index++) hash = Math.imul(hash ^ seed.charCodeAt(index), 16777619);
    return hash >>> 0;
}

/** Integer-only PRNG so every client derives the identical schedule from the round seed. */
function seededRandom(seed: string): () => number {
    let value = hashSeed(seed);
    return () => {
        value = (value + 0x6D2B79F5) | 0;
        let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
        mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
    };
}

function spawnTimes(random: () => number, perSecond: number, visible: number): number[] {
    const meanGap = Math.round(1000 / perSecond), times: number[] = [];
    let at = 300 + Math.floor(random() * meanGap);
    while (at <= ROUND_MS - visible) {
        times.push(at);
        // Gaps shrink as the round goes on, so the action builds towards the end.
        const ramp = 1.3 - 0.5 * at / ROUND_MS;
        at += Math.max(90, Math.floor(meanGap * ramp * (0.35 + 1.3 * random())));
    }
    return times;
}

const scheduleCache = new Map<string, Spawn[]>();
export function whackSchedule(seed: string, players: number): Spawn[] {
    const key = `${seed}:${players}`;
    const cached = scheduleCache.get(key);
    if (cached) return cached;
    const random = seededRandom(seed);
    const events = [
        ...spawnTimes(random, penguinRate(players), PENGUIN_VISIBLE_MS).map((at) => ({ at, kind: 'penguin' as const })),
        ...spawnTimes(random, portraitRate(players), PORTRAIT_VISIBLE_MS).map((at) => ({ at, kind: 'portrait' as const }))
    ].sort((a, b) => a.at - b.at || (a.kind < b.kind ? -1 : 1));
    const freeAt = Array<number>(CELLS).fill(0), spawns: Spawn[] = [];
    for (const event of events) {
        const free = freeAt.flatMap((time, cell) => time <= event.at ? [cell] : []);
        if (free.length === 0) continue;
        const cell = free[Math.floor(random() * free.length)]!;
        freeAt[cell] = event.at + visibleMs(event.kind) + CELL_REST_MS;
        spawns.push({ ...event, cell, target: event.kind === 'portrait' ? Math.floor(random() * players) : -1 });
    }
    if (scheduleCache.size > 8) scheduleCache.clear();
    scheduleCache.set(key, spawns);
    return spawns;
}

/** Index of the spawn that can be hit in this cell at the given round time, or -1. */
export function spawnAt(spawns: readonly Spawn[], cell: number, elapsed: number): number {
    return spawns.findIndex((spawn) => spawn.cell === cell && elapsed >= spawn.at && elapsed < spawn.at + visibleMs(spawn.kind) + HIT_GRACE_MS);
}

function finish(round: Round, data: WhackState): { round: Round; placements: Placements } {
    const best = Math.max(...data.order.map((id) => data.scores[id]!));
    return {
        round: { ...round, data: { ...data, finished: true, winners: data.order.filter((id) => data.scores[id] === best) } satisfies WhackState },
        placements: rankCompetitors(data.order.map((id) => ({ players: [id], value: data.scores[id]! })))
    };
}

const unitHash = (text: string): number => hashSeed(text) / 4294967296;

// Scene geometry in SVG units. Row 0 is furthest away.
const VIEW_W = 1000, VIEW_H = 680;
const ROW_SCALE = Array.from({ length: GRID }, (_, row) => .72 + .055 * row);
const ROW_Y = ROW_SCALE.reduce<number[]>((ys, scale, row) => [...ys, row === 0 ? 330 : ys[row - 1]! + 60 * (ROW_SCALE[row - 1]! + scale) / 2], []);
export const holePosition = (cell: number): { x: number; y: number; s: number } => {
    const row = Math.floor(cell / GRID), column = cell % GRID, s = ROW_SCALE[row]!;
    return { x: VIEW_W / 2 + (column - (GRID - 1) / 2) * 148 * s, y: ROW_Y[row]!, s };
};
const HIDDEN_DROP = 118;

function riseOffset(age: number, visible: number): number {
    if (age < 0 || age >= visible) return HIDDEN_DROP;
    const up = 90, down = 100;
    if (age < up) { const t = age / up; return HIDDEN_DROP * (1 - t) * (1 - t) - 10 * Math.sin(Math.PI * t); }
    if (age > visible - down) { const t = (age - (visible - down)) / down; return HIDDEN_DROP * t * t; }
    return 0;
}

function Hole(): React.ReactNode {
    return <>
        <ellipse cx="0" cy="4" rx="60" ry="32" fill="#BFE6F4" />
        <ellipse cx="0" cy="0" rx="52" ry="26" fill="#0B3550" />
        <ellipse cx="0" cy="3" rx="44" ry="18" fill="#124B6E" />
        <path d="M-40 -6 Q-18 -14 8 -12" fill="none" stroke="#5FB4D6" strokeWidth="3" strokeLinecap="round" opacity=".7" />
    </>;
}

function HoleLip(): React.ReactNode {
    return <path d="M-53 1 Q-50 29 0 30 Q50 29 53 1 Q46 21 0 22 Q-46 21 -53 1 Z" fill="#F4FBFF" />;
}

function Penguin({ dizzy }: { dizzy: boolean }): React.ReactNode {
    return <g>
        <ellipse cx="0" cy="-38" rx="35" ry="50" fill="#1D2633" />
        <ellipse cx="0" cy="-30" rx="24" ry="37" fill="#F7FBFF" />
        <path d="M-33 -48 Q-50 -26 -40 -4 Q-30 -22 -28 -38 Z M33 -48 Q50 -26 40 -4 Q30 -22 28 -38 Z" fill="#1D2633" />
        {dizzy ? <g stroke="#1A1423" strokeWidth="3" strokeLinecap="round">
            <path d="M-15 -66 L-5 -56 M-5 -66 L-15 -56 M5 -66 L15 -56 M15 -66 L5 -56" />
        </g> : <>
            <circle cx="-10" cy="-61" r="5" fill="#fff" /><circle cx="10" cy="-61" r="5" fill="#fff" />
            <circle cx="-9" cy="-60" r="2.6" fill="#1A1423" /><circle cx="9" cy="-60" r="2.6" fill="#1A1423" />
        </>}
        <path d="M-8 -51 H8 L0 -42 Z" fill="#F29E1F" />
        <path d="M-30 -74 Q-26 -104 6 -110 Q30 -112 40 -96 Q20 -98 26 -78 Z" fill="#D7263D" />
        <path d="M-33 -78 Q0 -88 32 -78 L30 -70 Q0 -79 -31 -70 Z" fill="#FFF4E0" />
        <circle cx="42" cy="-96" r="7" fill="#FFF4E0" />
        {dizzy && <g fill="#F2B134" className="whack-stars">
            <path d="M-34 -112 l4 8 9 1 -7 6 2 9 -8 -5 -8 5 2 -9 -7 -6 9 -1 Z" />
            <path d="M30 -120 l3 6 7 1 -5 4 1 7 -6 -4 -6 4 1 -7 -5 -4 7 -1 Z" />
        </g>}
    </g>;
}

function Portrait({ avatarId, name, clipId, hit }: { avatarId: AvatarId | null; name: string; clipId: string; hit: boolean }): React.ReactNode {
    const source = avatarId ? avatarPortraitSource(avatarId) : undefined;
    return <g>
        <rect x="-5" y="-30" width="10" height="40" rx="3" fill="#8A5A3B" />
        <circle cx="0" cy="-66" r="43" fill={hit ? '#D7263D' : '#F2B134'} stroke="#1A1423" strokeWidth="4" />
        <g clipPath={`url(#${clipId})`}>
            <rect x="-37" y="-103" width="74" height="74" fill="#D5E0E1" />
            {source
                ? <image href={source} x="-37" y="-103" width="74" height="74" preserveAspectRatio="xMidYMid slice" />
                : <text x="0" y="-54" textAnchor="middle" fontSize="34" fontWeight="700" fill="#4A4E69">{name.slice(0, 1).toUpperCase()}</text>}
        </g>
        <rect x="-48" y="-28" width="96" height="22" rx="8" fill="#FFF4E0" stroke="#1A1423" strokeWidth="3" />
        <text x="0" y="-12" textAnchor="middle" fontSize="15" fontWeight="700" fill="#1A1423">{name.length > 10 ? `${name.slice(0, 9)}…` : name}</text>
        {hit && <path d="M-30 -96 L30 -36 M30 -96 L-30 -36" stroke="#D7263D" strokeWidth="9" strokeLinecap="round" opacity=".85" />}
    </g>;
}

function Iceberg({ x, y, scale, flip = false }: { x: number; y: number; scale: number; flip?: boolean }): React.ReactNode {
    return <g transform={`translate(${x} ${y}) scale(${flip ? -scale : scale} ${scale})`}>
        <path d="M-120 0 L-92 -58 L-60 -74 L-38 -132 L-6 -96 L22 -150 L58 -84 L88 -70 L124 0 Z" fill="#F4FBFF" />
        <path d="M-38 -132 L-6 -96 L-20 -40 L-60 -74 Z M22 -150 L58 -84 L40 -20 L14 -90 Z M88 -70 L124 0 L70 0 Z" fill="#BFE0EE" />
        <path d="M-120 0 H124 L110 14 H-104 Z" fill="#8FC9DE" opacity=".6" />
    </g>;
}

function ChristmasTreeFloe(): React.ReactNode {
    return <g transform="translate(150 262)">
        <g className="whack-bob">
            <ellipse cx="0" cy="8" rx="62" ry="13" fill="#E8F7FC" stroke="#9CCFE1" strokeWidth="3" />
            <rect x="-6" y="-14" width="12" height="20" fill="#6B3E26" />
            <path d="M0 -112 L-42 -12 H42 Z" fill="#1F7A4D" />
            <path d="M0 -112 L-30 -48 H30 Z M-34 -30 L0 -66 L34 -30 Z" fill="#2E9A63" />
            <path d="M-30 -36 Q0 -22 30 -40 M-20 -70 Q2 -58 20 -74" fill="none" stroke="#F2B134" strokeWidth="3" />
            <circle cx="-18" cy="-26" r="4" fill="#D7263D" /><circle cx="16" cy="-44" r="4" fill="#3A86FF" />
            <circle cx="-8" cy="-60" r="4" fill="#FF4FA3" /><circle cx="22" cy="-20" r="4" fill="#F2B134" />
            <path d="M0 -126 l5 9 10 1 -8 7 3 10 -10 -6 -10 6 3 -10 -8 -7 10 -1 Z" fill="#F2B134" />
            <rect x="18" y="-6" width="18" height="14" rx="2" fill="#D7263D" /><path d="M27 -6 V8" stroke="#F2B134" strokeWidth="3" />
        </g>
    </g>;
}

/** The static backdrop: sky, icebergs, open water, a floating tree, and the holed ice floe. */
function Backdrop(): React.ReactNode {
    return <>
        <defs>
            <linearGradient id="whack-sky" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#5D8FC9" /><stop offset=".65" stopColor="#A9D7EE" /><stop offset="1" stopColor="#E6F6FB" />
            </linearGradient>
            <linearGradient id="whack-water" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#2C7DA8" /><stop offset="1" stopColor="#14557D" />
            </linearGradient>
            <linearGradient id="whack-ice" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#D9F0F8" /><stop offset="1" stopColor="#F7FCFF" />
            </linearGradient>
        </defs>
        <rect width={VIEW_W} height="240" fill="url(#whack-sky)" />
        <path d="M0 80 Q250 20 520 70 T1000 50" fill="none" stroke="#9BF2C4" strokeWidth="26" opacity=".25" />
        <Iceberg x={330} y={236} scale={.75} /><Iceberg x={640} y={238} scale={1.1} flip /><Iceberg x={900} y={236} scale={.6} />
        <rect y="232" width={VIEW_W} height={VIEW_H - 232} fill="url(#whack-water)" />
        <path d="M0 250 Q60 244 120 250 T240 250 T360 250 T480 250 T600 250 T720 250 T840 250 T960 250 T1080 250" fill="none" stroke="#7CC4E2" strokeWidth="3" opacity=".6" />
        <ChristmasTreeFloe />
        <path d="M180 286 Q330 270 420 280 Q500 268 590 280 Q680 270 820 286 L910 420 Q975 540 1000 600 V680 H0 V600 Q25 540 90 420 Z" fill="url(#whack-ice)" stroke="#9CCFE1" strokeWidth="4" />
        <path d="M200 380 Q260 372 300 384 M720 360 Q780 366 800 380 M80 600 Q140 590 200 604 M820 620 Q880 610 940 624" fill="none" stroke="#BFE0EE" strokeWidth="4" strokeLinecap="round" />
    </>;
}

const playerColor = (order: readonly string[], id: string): string => PLAYER_COLORS[Math.max(0, order.indexOf(id)) % PLAYER_COLORS.length]!;

function WhackView({ round, playerId, players, player, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const svg = useRef<SVGSVGElement>(null);
    const [now, setNow] = useState(() => Date.now());
    const [cursor, setCursor] = useState(14);
    const [focused, setFocused] = useState(false);
    const [localSwings, setLocalSwings] = useState<{ cell: number; at: number }[]>([]);
    const lastLocalSwing = useRef(-Infinity);
    const clipId = `whack-portrait-${round.id}`;

    useEffect(() => {
        let frame = requestAnimationFrame(function step() { setNow(Date.now()); frame = requestAnimationFrame(step); });
        return () => { cancelAnimationFrame(frame); };
    }, []);

    const joined = data.order.includes(playerId);
    const hostNow = now - hostClockOffset;
    const elapsed = hostNow - data.startsAt;
    const spawns = whackSchedule(data.seed, data.order.length);
    const playing = !data.finished && hostNow >= data.startsAt && hostNow < data.endsAt;
    const find = (id: string) => players?.find((item) => item.id === id) ?? (id === playerId ? player : undefined);
    const name = (id: string): string => find(id)?.name ?? (id === playerId ? 'You' : 'Player');
    const avatar = (id: string): AvatarId | null => find(id)?.avatarId ?? null;

    // Spawns that are rising, up, sinking or still showing their bonk.
    const shown: { index: number; spawn: Spawn; offset: number; squash: number; claim?: { p: string; at: number } }[] = [];
    if (!data.finished && elapsed > -100) {
        for (let index = 0; index < spawns.length; index++) {
            const spawn = spawns[index]!;
            if (spawn.at > elapsed) break;
            const visible = visibleMs(spawn.kind);
            if (spawn.at + visible + BONK_MS < elapsed) continue;
            const claim = data.claims[index];
            if (claim) {
                const since = hostNow - claim.at;
                if (since >= BONK_MS || since < 0) continue;
                const squash = since < 90 ? 1 - .3 * since / 90 : .7;
                shown.push({ index, spawn, claim, squash, offset: since < 90 ? 0 : HIDDEN_DROP * Math.min(1, (since - 90) / (BONK_MS - 90)) });
            } else if (elapsed < spawn.at + visible) shown.push({ index, spawn, squash: 1, offset: riseOffset(elapsed - spawn.at, visible) });
        }
    }

    const swing = (cell: number): void => {
        const at = Date.now() - hostClockOffset;
        if (!joined || data.finished || at < data.startsAt || at >= data.endsAt || at - lastLocalSwing.current < SWING_COOLDOWN_MS) return;
        lastLocalSwing.current = at;
        setLocalSwings((items) => [...items.filter((item) => at - item.at < RING_MS), { cell, at }]);
        send({ cell, at });
        if ('vibrate' in navigator) navigator.vibrate(10);
    };

    const pickCell = (clientX: number, clientY: number): number | null => {
        const element = svg.current, matrix = element?.getScreenCTM();
        if (!element || !matrix) return null;
        const point = new DOMPoint(clientX, clientY).matrixTransform(matrix.inverse());
        // Prefer whatever is sticking up at that spot, front rows first.
        for (const item of [...shown].sort((a, b) => b.spawn.cell - a.spawn.cell)) {
            if (item.offset > 80) continue;
            const hole = holePosition(item.spawn.cell);
            const lx = (point.x - hole.x) / hole.s, ly = (point.y - hole.y) / hole.s;
            if (Math.abs(lx) < 48 && ly > -115 + item.offset && ly < 24) return item.spawn.cell;
        }
        let best: number | null = null, bestDistance = 2.2;
        for (let cell = 0; cell < CELLS; cell++) {
            const hole = holePosition(cell);
            const distance = ((point.x - hole.x) / (74 * hole.s)) ** 2 + ((point.y - hole.y) / (40 * hole.s)) ** 2;
            if (distance < bestDistance) { bestDistance = distance; best = cell; }
        }
        return best;
    };

    const onPointerDown = (event: React.PointerEvent<SVGSVGElement>): void => {
        if (event.button !== 0) return;
        event.preventDefault();
        svg.current?.focus();
        const cell = pickCell(event.clientX, event.clientY);
        if (cell === null) return;
        setCursor(cell);
        swing(cell);
    };
    const onKeyDown = (event: React.KeyboardEvent<SVGSVGElement>): void => {
        const moves: Record<string, [number, number]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
        const move = moves[event.key];
        if (move) {
            event.preventDefault();
            setCursor((cell) => {
                const row = Math.min(GRID - 1, Math.max(0, Math.floor(cell / GRID) + move[0]));
                const column = Math.min(GRID - 1, Math.max(0, cell % GRID + move[1]));
                return row * GRID + column;
            });
        } else if (event.key === ' ' || event.key === 'Enter') {
            event.preventDefault();
            if (!event.repeat) swing(cursor);
        }
    };

    if (!joined) return <p>This contest is underway. You can play in the next game.</p>;

    const rings = [
        ...data.swings.filter((item) => item.p !== playerId).map((item) => ({ key: `s${item.n}`, cell: item.cell, at: item.at, color: playerColor(data.order, item.p), mine: false })),
        ...localSwings.map((item) => ({ key: `l${item.at}`, cell: item.cell, at: item.at, color: playerColor(data.order, playerId), mine: true }))
    ].filter((item) => hostNow - item.at >= 0 && hostNow - item.at < RING_MS);
    const popups = data.swings.filter((item) => (item.r === 'penguin' || item.r === 'portrait') && hostNow - item.at < 800 && hostNow >= item.at);
    const myScore = data.scores[playerId] ?? 0;
    const countdown = Math.ceil((data.startsAt - hostNow) / 1000);
    const secondsLeft = Math.max(0, Math.ceil((data.endsAt - Math.max(data.startsAt, hostNow)) / 1000));
    const standings = [...data.order].sort((a, b) => data.scores[b]! - data.scores[a]!);
    const rank = (id: string): number => 1 + data.order.filter((other) => data.scores[other]! > data.scores[id]!).length;
    const banner = data.finished
        ? data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'You tie for first!' : `${data.winners.map(name).join(', ')} wins!`
        : countdown > 0 ? String(countdown) : elapsed < 700 ? 'WHACK!' : !playing ? 'Time!' : '';

    return <section className="whack-game">
        <div className="whack-stage">
            <svg ref={svg} className="whack-scene" viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} tabIndex={0} role="application"
                aria-label="Ice floe with a six by six grid of holes. Tap a penguin to whack it; avoid the character portraits. Arrow keys move the target and Space or Enter swings."
                onPointerDown={onPointerDown} onKeyDown={onKeyDown} onFocus={() => { setFocused(true); }} onBlur={() => { setFocused(false); }}
                onContextMenu={(event) => { event.preventDefault(); }}>
                <defs>
                    <clipPath id={`${clipId}-hole`} clipPathUnits="userSpaceOnUse">
                        <rect x="-80" y="-240" width="160" height="240" /><ellipse cx="0" cy="0" rx="52" ry="26" />
                    </clipPath>
                    <clipPath id={clipId} clipPathUnits="userSpaceOnUse"><circle cx="0" cy="-66" r="37" /></clipPath>
                </defs>
                <Backdrop />
                {Array.from({ length: CELLS }, (_, cell) => {
                    const hole = holePosition(cell), item = shown.find((entry) => entry.spawn.cell === cell);
                    const target = item?.spawn.kind === 'portrait' ? data.order[item.spawn.target] : undefined;
                    return <g key={cell} transform={`translate(${hole.x} ${hole.y}) scale(${hole.s})`}>
                        <Hole />
                        {item && item.offset < HIDDEN_DROP && <g clipPath={`url(#${clipId}-hole)`}>
                            <g key={item.index} transform={`translate(0 ${item.offset}) scale(${2 - item.squash} ${item.squash})`}>
                                {item.spawn.kind === 'penguin'
                                    ? <Penguin dizzy={Boolean(item.claim)} />
                                    : target !== undefined && <Portrait avatarId={avatar(target)} name={name(target)} clipId={clipId} hit={Boolean(item.claim)} />}
                            </g>
                        </g>}
                        <HoleLip />
                        {focused && cell === cursor && <ellipse className="whack-cursor" cx="0" cy="2" rx="64" ry="27" fill="none" stroke="#1A1423" strokeWidth="4" strokeDasharray="10 8" />}
                    </g>;
                })}
                {rings.map((ring) => {
                    const hole = holePosition(ring.cell), t = (hostNow - ring.at) / RING_MS;
                    return <g key={ring.key} transform={`translate(${hole.x} ${hole.y}) scale(${hole.s})`} opacity={1 - t * t} pointerEvents="none">
                        <ellipse cx="0" cy="2" rx={56 + 22 * t} ry={22 + 9 * t} fill="none" stroke="#1A1423" strokeWidth={ring.mine ? 11 : 8} />
                        <ellipse cx="0" cy="2" rx={56 + 22 * t} ry={22 + 9 * t} fill="none" stroke={ring.color} strokeWidth={ring.mine ? 7 : 5} />
                        {ring.mine && t < .35 && <g transform={`translate(34 -40) rotate(${-55 + 160 * t / .35})`}>
                            <rect x="-5" y="-70" width="10" height="70" rx="4" fill="#8A5A3B" />
                            <rect x="-26" y="-92" width="52" height="28" rx="8" fill="#D7263D" stroke="#FFF4E0" strokeWidth="5" />
                        </g>}
                    </g>;
                })}
                {popups.map((item) => {
                    const hole = holePosition(item.cell), t = (hostNow - item.at) / 800;
                    return <text key={`p${item.n}`} x={hole.x} y={hole.y - 120 * hole.s - 50 * t} textAnchor="middle" pointerEvents="none"
                        className="whack-popup" opacity={1 - t * t} fill={item.r === 'penguin' ? '#1F7A4D' : '#D7263D'} fontSize={44 * hole.s}>
                        {item.r === 'penguin' ? '+1' : '−1'}
                        {item.p !== playerId && <tspan fontSize={22 * hole.s} fill={playerColor(data.order, item.p)} dx="6">{name(item.p).slice(0, 10)}</tspan>}
                    </text>;
                })}
            </svg>
            <div className="whack-hud" aria-hidden="true">
                <div className="whack-topbar">
                    <span className="whack-swatch" style={{ background: playerColor(data.order, playerId) }} />
                    <span>Score {myScore}</span>
                    <span className={`whack-timer${playing && secondsLeft <= 10 ? ' urgent' : ''}`}>⏱ {secondsLeft}s</span>
                </div>
                {banner && <div key={banner} className={`whack-banner${data.finished ? ' final' : ''}`}>{banner}</div>}
            </div>
        </div>
        <p className="sr-only" role="status">{banner}</p>
        <ol className="whack-leaderboard" aria-label={data.finished ? 'Final scores' : 'Live scores'}>
            {standings.map((id) => <li key={id} className={id === playerId ? 'me' : undefined}>
                <span className="whack-rank">{rank(id)}.</span>
                <span className="whack-swatch" style={{ background: playerColor(data.order, id) }} />
                <AvatarPortrait avatarId={avatar(id)} />
                <span className="whack-name">{name(id)}{id === playerId ? ' (you)' : ''}</span>
                {data.finished && <small>🐧 {data.penguins[id]} · 🖼 {data.portraits[id]}</small>}
                <strong>{data.scores[id]}</strong>
            </li>)}
        </ol>
        {!data.finished && <p className="hint">Whack penguins for +1 as they pop out of the ice. Character portraits pop up too: hitting one costs a point. Each target goes to the first player who hits it. Rings show where everyone is swinging, in their colour.</p>}
    </section>;
}

export const penguinWhack: GamePlugin = {
    instructions: ['Tap penguins as they pop out of the ice: +1 each.', 'Avoid character portraits: −1 each.', 'First hit claims a target. Most points wins!'],
    id: 'penguin-whack', name: 'Penguin Whack', previewPlayerCount: 6, previewBotsActOnTick: true,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Penguin Whack needs 2 to 12 different players.');
        const order = shufflePlayers(ids), startsAt = Date.now() + READY_MS, zero = () => Object.fromEntries(order.map((id) => [id, 0]));
        return { id: crypto.randomUUID(), gameId: 'penguin-whack', data: {
            order, seed: crypto.randomUUID(), startsAt, endsAt: startsAt + ROUND_MS, scores: zero(), penguins: zero(), portraits: zero(),
            claims: {}, swings: [], lastSwing: {}, swingSeq: 0, finished: false, winners: []
        } satisfies WhackState };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round), now = Date.now();
        if (data.finished || !data.order.includes(playerId) || typeof action !== 'object' || action === null
            || !('cell' in action) || !('at' in action) || typeof action.cell !== 'number' || !Number.isInteger(action.cell)
            || action.cell < 0 || action.cell >= CELLS || typeof action.at !== 'number' || !Number.isFinite(action.at)) return null;
        const cell = action.cell, at = Math.min(now, Math.max(action.at, now - LATENCY_ALLOWANCE_MS));
        if (at < data.startsAt || at >= data.endsAt) return null;
        const last = data.lastSwing[playerId];
        if (last !== undefined && at - last < SWING_COOLDOWN_MS) return null;
        const spawns = whackSchedule(data.seed, data.order.length);
        const claims = Object.fromEntries(Object.entries(data.claims)
            .filter(([index]) => data.startsAt + spawns[Number(index)]!.at + visibleMs(spawns[Number(index)]!.kind) + CLAIM_KEEP_MS > now));
        const index = spawnAt(spawns, cell, at - data.startsAt);
        let result: SwingResult = 'miss';
        if (index >= 0) {
            if (claims[index]) result = 'taken';
            else { result = spawns[index]!.kind; claims[index] = { p: playerId, at }; }
        }
        const bump = (record: Record<string, number>, when: boolean, by = 1) => when ? { ...record, [playerId]: record[playerId]! + by } : record;
        const swingSeq = data.swingSeq + 1;
        const next: WhackState = {
            ...data, claims, swingSeq,
            scores: bump(data.scores, result === 'penguin' || result === 'portrait', result === 'penguin' ? 1 : -1),
            penguins: bump(data.penguins, result === 'penguin'), portraits: bump(data.portraits, result === 'portrait'),
            lastSwing: { ...data.lastSwing, [playerId]: at },
            swings: [...data.swings.filter((item) => item.at > now - SWING_KEEP_MS), { n: swingSeq, p: playerId, cell, at, r: result }].slice(-48)
        };
        return { round: { ...round, data: next }, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        return data.finished || now < data.endsAt ? null : finish(round, data);
    },
    previewBotAction: (round, id) => {
        const data = state(round), now = Date.now();
        if (data.finished || !data.order.includes(id) || now < data.startsAt || now >= data.endsAt) return null;
        const last = data.lastSwing[id];
        if (last !== undefined && now - last < SWING_COOLDOWN_MS) return null;
        const spawns = whackSchedule(data.seed, data.order.length), elapsed = now - data.startsAt;
        for (let spawnIndex = 0; spawnIndex < spawns.length; spawnIndex++) {
            const spawn = spawns[spawnIndex]!;
            if (spawn.at > elapsed) break;
            if (elapsed >= spawn.at + visibleMs(spawn.kind) || data.claims[spawnIndex]) continue;
            const roll = unitHash(`${data.seed}:${spawnIndex}:${id}`);
            // Bots occasionally whack a portrait by mistake and sometimes miss a penguin entirely.
            if (spawn.kind === 'portrait' ? roll > .12 : roll > .8) continue;
            const reaction = 230 + unitHash(`${id}:${spawnIndex}:${data.seed}`) * 320;
            if (elapsed - spawn.at >= reaction) return { cell: spawn.cell, at: now };
        }
        return null;
    },
    PlayerView: WhackView
};
