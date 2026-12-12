import { useEffect, useState } from 'react';
import { shufflePlayers } from './partyArt';
import PartyArena, { type ArenaPoint } from './PartyArena';
import { rankCompetitors } from './scoring';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import VirtualJoystick from './VirtualJoystick';
import '../styles/gingerbread-slice.css';

interface Point { x: number; y: number }
export interface SliceTeam {
    players: string[]; computerPlayers?: string[]; ends: [ArenaPoint, ArenaPoint]; locked: string[];
    error: number; errors: number[];
}
export interface SliceState {
    teams: SliceTeam[]; stage: number; phase: 'cut' | 'results' | 'finished';
    deadline: number; finished: boolean; winners: string[][];
}

export const CUT_MS = 15_000;
export const CUT_RESULTS_MS = 4_000;
export const ENDPOINT_LIMIT = 4.5;
export const ENDPOINT_MIN_RADIUS = 3.8;
export const ENDPOINT_MIN_GAP = 4;
/** Arena units per second at full joystick deflection. */
export const ENDPOINT_SPEED = 5;
export const JOYSTICK_STEP_MS = 100;
const COMPUTER_ID_PREFIX = 'computer:gingerbread-slice:';
export const sliceShapes: ArenaPoint[][] = [
    [{ x: -1, z: -2.8 }, { x: 1, z: -2.8 }, { x: 1.5, z: -1.8 }, { x: 1, z: -1.3 },
        { x: 3.3, z: -1.8 }, { x: 3.5, z: -.7 }, { x: 1.7, z: .1 }, { x: 2.8, z: 3 },
        { x: 1.2, z: 3.5 }, { x: 0, z: 1.7 }, { x: -.9, z: 3.5 }, { x: -2.2, z: 2.4 },
        { x: -1.4, z: 0 }, { x: -2.8, z: 1 }, { x: -3.2, z: 0 }, { x: -1, z: -1.3 }, { x: -1.5, z: -1.8 }],
    [{ x: -3.5, z: -1 }, { x: -2.4, z: -2.3 }, { x: .3, z: -2.8 }, { x: 2.8, z: -1.4 },
        { x: 2.3, z: 0 }, { x: 3.2, z: 1.2 }, { x: 1.8, z: 2.8 }, { x: -1.3, z: 3.3 }, { x: -3.2, z: 1.8 }],
    [{ x: -1, z: -3 }, { x: 1.5, z: -3 }, { x: .5, z: -2 }, { x: 3, z: -.5 },
        { x: 3.5, z: 2 }, { x: 1, z: 3 }, { x: -2.3, z: 2.5 }, { x: -2.8, z: 0 }, { x: -1.5, z: -1.5 }]
];
const names = ['Dancing gingerbread', 'Festive steak', "Santa's sack"];
const state = (round: Round): SliceState => round.data as SliceState;
const initialEnds = (): [ArenaPoint, ArenaPoint] => [{ x: -2.5, z: -4 }, { x: -2.5, z: 4 }];
const pairCount = (team: SliceTeam): number => Math.ceil(team.players.length / 2);
const owner = (team: SliceTeam, stage: number, slot: number): string => {
    const first = (stage % pairCount(team)) * 2;
    return team.players[first + slot] ?? team.players[first]!;
};
const pair = (team: SliceTeam, stage: number): string[] => [...new Set([owner(team, stage, 0), owner(team, stage, 1)])];
const computerPlayers = (team: SliceTeam): Set<string> => new Set(team.computerPlayers ?? []);
const realPair = (team: SliceTeam, stage: number): string[] => pair(team, stage).filter((id) => !computerPlayers(team).has(id));
const cutCount = (teams: SliceTeam[]): number => {
    const counts = teams.map(pairCount);
    let total = 3;
    while (counts.some((count) => total % count !== 0)) total++;
    return total;
};
const pairResults = (teams: SliceTeam[]): { players: string[]; error: number }[] => teams.flatMap((team) =>
    Array.from({ length: pairCount(team) }, (_, index) => {
        const errors = team.errors.filter((_, stage) => stage % pairCount(team) === index);
        return { players: realPair(team, index), error: errors.reduce((sum, error) => sum + error, 0) / errors.length };
    }));

function computerEndpoint(shape: ArenaPoint[], humanEnd: ArenaPoint, otherEnd: ArenaPoint): ArenaPoint {
    let best = otherEnd, bestError = endpointError(shape, humanEnd, otherEnd);
    for (let step = 0; step < 180; step++) {
        const angle = step * Math.PI / 90;
        const candidate = { x: Math.cos(angle) * 4.2, z: Math.sin(angle) * 4.2 };
        if (tooClose(candidate, humanEnd)) continue;
        const error = endpointError(shape, humanEnd, candidate);
        if (error < bestError) { best = candidate; bestError = error; }
    }
    return best;
}

function runComputerPartners(round: Round): Round {
    const data = state(round);
    if (data.phase !== 'cut') return round;
    const teams = data.teams.map((team) => {
        const bots = computerPlayers(team);
        if (!bots.size) return team;
        const bot = [...bots][0]!;
        if (team.locked.includes(bot)) return team;
        const botSlot = team.players.indexOf(bot) % 2;
        const human = owner(team, data.stage, 1 - botSlot);
        const humanSlot = botSlot === 0 ? 1 : 0;
        const ends: [ArenaPoint, ArenaPoint] = [...team.ends];
        const currentBotEnd = ends[botSlot]!;
        const nextEnd = computerEndpoint(sliceShapes[data.stage % sliceShapes.length]!, ends[humanSlot], currentBotEnd);
        let teamChanged = false;
        if (nextEnd.x !== currentBotEnd.x || nextEnd.z !== currentBotEnd.z) {
            ends[botSlot] = nextEnd;
            teamChanged = true;
        }
        const locked = team.locked.includes(human) && !team.locked.includes(bot)
            ? [...team.locked, bot] : team.locked;
        if (locked !== team.locked) teamChanged = true;
        return teamChanged ? { ...team, ends, locked } : team;
    });
    return teams.some((team, index) => team !== data.teams[index]) ? { ...round, data: { ...data, teams } } : round;
}

/** Projects any requested point onto the band where endpoints may sit, around the outside of the shape. */
export function clampEndpoint(point: ArenaPoint, fallback: ArenaPoint = { x: -1, z: 0 }): ArenaPoint {
    let x = Math.max(-ENDPOINT_LIMIT, Math.min(ENDPOINT_LIMIT, point.x));
    let z = Math.max(-ENDPOINT_LIMIT, Math.min(ENDPOINT_LIMIT, point.z));
    let radius = Math.hypot(x, z);
    if (radius < 1e-6) { x = fallback.x; z = fallback.z; radius = Math.hypot(x, z) || 1; }
    if (radius < ENDPOINT_MIN_RADIUS) { x *= ENDPOINT_MIN_RADIUS / radius; z *= ENDPOINT_MIN_RADIUS / radius; }
    return { x, z };
}

const tooClose = (a: ArenaPoint, b: ArenaPoint): boolean => Math.hypot(a.x - b.x, a.z - b.z) < ENDPOINT_MIN_GAP;

/** Moves an endpoint by a joystick vector (screen y negative is away from the viewer) for elapsed milliseconds. */
export function stepEndpoint(from: ArenaPoint, input: { x: number; y: number }, elapsedMs: number, other: ArenaPoint): ArenaPoint {
    const magnitude = Math.hypot(input.x, input.y);
    if (!Number.isFinite(magnitude) || magnitude < .05 || elapsedMs <= 0) return from;
    const scale = Math.min(1, magnitude) / magnitude * ENDPOINT_SPEED * Math.min(elapsedMs, 250) / 1000;
    const next = clampEndpoint({ x: from.x + input.x * scale, z: from.z + input.y * scale }, from);
    return tooClose(next, other) ? from : next;
}

export interface JoystickControl { active: boolean; stage: number; slot: number; ends?: [ArenaPoint, ArenaPoint]; send: (action: unknown) => void }

/**
 * Turns held joystick input into absolute `move` actions. Each action carries the full endpoint position, so a newer
 * move can replace any pending one; releasing the stick sends one final move at the last requested position.
 */
export function createJoystickDriver(): {
    setControl: (control: JoystickControl) => void; setStick: (value: { x: number; y: number }) => void; step: (elapsedMs: number) => void;
} {
    let control: JoystickControl = { active: false, stage: -1, slot: -1, send: () => undefined };
    let stick = { x: 0, y: 0 };
    let local: ArenaPoint | undefined;
    return {
        setControl: (next) => {
            if (next.stage !== control.stage || next.slot !== control.slot || !next.active) local = undefined;
            control = next;
        },
        setStick: (value) => {
            stick = value;
            if (value.x !== 0 || value.y !== 0) return;
            if (local && control.active) control.send({ stage: control.stage, type: 'move', slot: control.slot, x: local.x, z: local.z });
            local = undefined;
        },
        step: (elapsedMs) => {
            const { active, stage, slot, ends, send } = control;
            if (!active || !ends || (slot !== 0 && slot !== 1) || (stick.x === 0 && stick.y === 0)) return;
            const from = local ?? ends[slot];
            const next = stepEndpoint(from, stick, elapsedMs, ends[1 - slot]!);
            if (next === from) return;
            local = next;
            send({ stage, type: 'move', slot, x: next.x, z: next.z });
        }
    };
}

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

export function sliceError(shape: Point[], top: number, bottom: number): number {
    return endpointError(shape.map((p) => ({ x: p.x, z: p.y })), { x: top, z: 0 }, { x: bottom, z: 100 });
}

export function moveEndpoint(end: ArenaPoint, other: ArenaPoint, x: number, y: number): ArenaPoint | null {
    const next = stepEndpoint(end, { x, y }, 40, other);
    return next === end ? null : next;
}

function resolveCut(round: Round, now: number): { round: Round; awards?: Record<string, number>; placements?: string[][][] } {
    const data = state(round);
    const teams = data.teams.map((team) => {
        const error = endpointError(sliceShapes[data.stage % sliceShapes.length]!, team.ends[0], team.ends[1]);
        return { ...team, error: team.error + error, errors: [...team.errors, error] };
    });
    const finished = data.stage === cutCount(teams) - 1;
    const pairs = finished ? pairResults(teams) : [];
    const placements = finished ? rankCompetitors(pairs.map((entry) => ({ players: entry.players, value: -Math.round(entry.error * 1000) }))) : undefined;
    const winners = placements?.[0] ?? [];
    const awards = finished ? Object.fromEntries(winners.flatMap((winner) => winner.map((id) => [id, winners.length === 1 ? 5 : 2]))) : undefined;
    return { round: { ...round, data: { ...data, teams, phase: finished ? 'finished' : 'results',
        deadline: now + CUT_RESULTS_MS, finished, winners } }, ...(awards && placements ? { awards, placements } : {}) };
}

function SliceView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round), index = data.teams.findIndex((team) => team.players.includes(playerId));
    const [now, setNow] = useState(Date.now);
    const [driver] = useState(createJoystickDriver);
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 100);
        return () => { clearInterval(timer); };
    }, []);
    useEffect(() => {
        let last = performance.now();
        const timer = window.setInterval(() => {
            const time = performance.now();
            driver.step(time - last); last = time;
        }, JOYSTICK_STEP_MS);
        return () => { clearInterval(timer); };
    }, [driver]);
    const team = data.teams[index] ?? data.teams[0]!;
    const slot = index < 0 ? -1 : owner(team, data.stage, 0) === playerId ? 0 : owner(team, data.stage, 1) === playerId ? 1 : -1;
    const active = data.phase === 'cut' && now - hostClockOffset < data.deadline && slot >= 0 && !team.locked.includes(playerId);
    useEffect(() => {
        driver.setControl({ active, stage: data.stage, slot, ends: team.ends, send });
    }, [driver, active, data.stage, slot, team.ends, send]);
    if (index < 0 && !data.finished) return <p>This contest is underway. You can play in the next game.</p>;
    const moveTo = (p: ArenaPoint): void => {
        if (slot !== 0 && slot !== 1) return;
        const next = clampEndpoint(p, team.ends[slot]);
        if (tooClose(next, team.ends[1 - slot]!)) return;
        send({ stage: data.stage, type: 'move', slot, x: next.x, z: next.z });
    };
    const name = (id: string): string => computerPlayers(team).has(id) ? 'Computer player' : players?.find((p) => p.id === id)?.name ?? 'Player';
    const cutters = pair(team, data.stage);
    const actors = cutters.map((id) => {
        const endpoint = team.ends[owner(team, data.stage, 0) === id ? 0 : 1];
        return { id, ...endpoint, label: name(id) };
    });
    const winners = data.winners.flat();
    const winningActors = winners.map((id, i) => ({ id, x: (i - (winners.length - 1) / 2) * 2, z: 0, label: name(id), jumping: true }));
    const results = data.phase !== 'cut';
    const leaderboard = data.teams.flatMap((item) => item.players.filter((id) => !computerPlayers(item).has(id)).map((id) => {
        const cuts = item.errors.filter((_, stage) => owner(item, stage, 0) === id || owner(item, stage, 1) === id);
        return { id, accuracy: cuts.length ? 100 - cuts.reduce((sum, error) => sum + error, 0) / cuts.length : null,
            last: cuts.length ? 100 - cuts[cuts.length - 1]! : null };
    })).sort((a, b) => (b.accuracy ?? -1) - (a.accuracy ?? -1));
    return <section className="slice-game">
        <p><strong>{names[data.stage % names.length]} · Cut {data.stage + 1}/{cutCount(data.teams)}{data.phase === 'cut' ? ` · ${Math.max(0, Math.ceil((data.deadline + hostClockOffset - now) / 1000))}s` : ''}</strong></p>
        {!results && <p>Move your end of the line, then both cutters lock it. The current line is cut when the timer runs out.</p>}
        <div className="slice-scene">
            {data.phase === 'finished' ? <PartyArena players={players} playerId={playerId} actors={winningActors} size={7} label="Winning cutters celebrate" />
                : <PartyArena players={players} playerId={playerId} actors={actors} size={7} label="Your team's cutting table"
                    polygons={[{ id: 'shape', points: sliceShapes[data.stage % sliceShapes.length]!, color: '#6B3E26', height: .7 }]}
                    lines={[{ id: 'cut', from: team.ends[0], to: team.ends[1], y: .95 }]}
                    {...(active ? { onMove: moveTo } : {})} />}
            {results && <div className="slice-leaderboard" role="status" key={data.stage}>
                <h3>{data.finished ? 'Final results' : `Cut ${data.stage + 1} results`}</h3>
                {data.finished && <p>{winners.map(name).join(' & ')} win{data.winners.length > 1 ? ' in a tie' : ''}!</p>}
                <p>Average accuracy · 100% is a perfect half</p>
                <ol>{leaderboard.map((entry) => <li key={entry.id}><span>{name(entry.id)}</span><strong>{entry.accuracy === null ? 'Awaiting a cut' : `${entry.accuracy.toFixed(2)}%`}</strong>
                    {entry.last !== null && <small> · Last cut {entry.last.toFixed(2)}%</small>}</li>)}</ol>
            </div>}
        </div>
        {data.phase === 'cut' && slot >= 0 && <VirtualJoystick label="Move your end of the cutting line" disabled={!active}
            onChange={driver.setStick} />}
        {data.phase === 'cut' && (slot < 0 ? <p role="status">{cutters.map(name).join(' and ')} are cutting. You will rotate in for a later cut.</p>
            : <button type="button" disabled={!active} onClick={() => { send({ stage: data.stage, type: 'lock' }); }}>Lock cutting line</button>)}
        {computerPlayers(team).size > 0 && data.phase === 'cut' && <p className="hint">Your computer partner adjusts the other endpoint.</p>}
    </section>;
}

export const gingerbreadSlice: GamePlugin = {
    instructions: 'Use the joystick or arena arrow keys to move your endpoint, then lock the cutting line with your teammate or computer partner. Divide each treat as evenly as possible.',
    id: 'gingerbread-slice', name: 'Gingerbread Slice', mode: 'Teams', previewPlayerCount: 4,
    createRound: (ids, sides) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Gingerbread Slice needs 2 to 12 different players.');
        const order = shufflePlayers(ids);
        const teams = [0, 1].map((i): SliceTeam => {
            const players = sides?.[i] ?? order.filter((_, j) => j % 2 === i);
            if (players.length !== 1) return { players, ends: initialEnds(), locked: [], error: 0, errors: [] };
            const bot = `${COMPUTER_ID_PREFIX}${crypto.randomUUID()}`;
            return { players: [players[0]!, bot], computerPlayers: [bot], ends: initialEnds(), locked: [], error: 0, errors: [] };
        });
        return { id: crypto.randomUUID(), gameId: 'gingerbread-slice', participantIds: [...ids],
            data: { teams, stage: 0, phase: 'cut', deadline: Date.now() + CUT_MS, finished: false, winners: [] } };
    },
    addPlayer: (round) => round,
    play: (round, id, action) => {
        const data = state(round), index = data.teams.findIndex((team) => team.players.includes(id));
        if (index < 0 || data.phase !== 'cut' || Date.now() >= data.deadline || typeof action !== 'object' || action === null || !('stage' in action) || !('type' in action)) return null;
        const team = data.teams[index]!;
        if (action.stage !== data.stage || ![owner(team, data.stage, 0), owner(team, data.stage, 1)].includes(id) || team.locked.includes(id)) return null;
        let updated: SliceTeam;
        if (action.type === 'move') {
            if (!('slot' in action) || (action.slot !== 0 && action.slot !== 1) || owner(team, data.stage, action.slot) !== id
                || !('x' in action) || !('z' in action) || typeof action.x !== 'number' || typeof action.z !== 'number'
                || !Number.isFinite(action.x) || !Number.isFinite(action.z)) return null;
            const point = clampEndpoint({ x: action.x, z: action.z }, team.ends[action.slot]);
            if (tooClose(point, team.ends[1 - action.slot]!)) return null;
            const ends: [ArenaPoint, ArenaPoint] = [...team.ends];
            ends[action.slot] = point;
            updated = { ...team, ends };
        } else if (action.type === 'lock') updated = { ...team, locked: [...team.locked, id] };
        else return null;
        const teams = data.teams.map((item, i) => i === index ? updated : item);
        const next = { ...round, data: { ...data, teams } };
        if (teams.every((item) => [owner(item, data.stage, 0), owner(item, data.stage, 1)].every((holder) => item.locked.includes(holder)))) {
            return { ...resolveCut(next, Date.now()), points: 0 };
        }
        return { round: next, points: 0 };
    },
    tick: (round, now) => {
        const current = runComputerPartners(round);
        const data = state(current);
        if (data.phase === 'finished') return null;
        if (data.phase === 'cut') {
            const allLocked = data.teams.every((team) =>
                [owner(team, data.stage, 0), owner(team, data.stage, 1)].every((holder) => team.locked.includes(holder)));
            if (allLocked) return resolveCut(current, now);
            if (now < data.deadline) return current === round ? null : { round: current };
            return resolveCut(current, now);
        }
        if (now < data.deadline) return null;
        return { round: { ...current, data: { ...data, stage: data.stage + 1, phase: 'cut', deadline: now + CUT_MS,
            teams: data.teams.map((team) => ({ ...team, ends: initialEnds(), locked: [] })) } } };
    },
    previewBotAction: (round, id) => {
        const data = state(round), team = data.teams.find((item) => item.players.includes(id));
        if (!team || data.phase !== 'cut' || Date.now() >= data.deadline || team.locked.includes(id) || ![owner(team, data.stage, 0), owner(team, data.stage, 1)].includes(id)) return null;
        return { stage: data.stage, type: 'lock' };
    },
    PlayerView: SliceView
};
