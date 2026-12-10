import { useEffect, useRef, useState } from 'react';
import { PartyArena, type ArenaPoint } from './PartyArena';
import { shufflePlayers } from './partyArt';
import { rankCompetitors } from './scoring';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/garland-gauntlet.css';

interface Knockback extends ArenaPoint { at: number }
interface GauntletState {
    order: string[];
    alive: string[];
    platforms: Record<string, number>;
    positions: Record<string, ArenaPoint>;
    movedAt: Record<string, number>;
    jumps: Record<string, number>;
    knocked: Record<string, Knockback>;
    startedAt: number;
    updatedAt: number;
    finished: boolean;
    winners: string[];
}

const READY_MS = 10_000, JUMP_MS = 900, COOLDOWN_MS = 1_100, JUMP_BUFFER_MS = 150;
const TAU = Math.PI * 2, INITIAL_SPEED = TAU / 8, ACCELERATION = .05, PLATFORM_RADIUS = 3.2;
export const gauntletArena = {
    playerRadius: .55, garlandLength: 10, garlandWidth: .8,
    platforms: Array.from({ length: 4 }, (_, i) => ({
        id: `platform-${i}`, x: Math.cos(Math.PI / 4 + i * TAU / 4) * 6.2,
        z: Math.sin(Math.PI / 4 + i * TAU / 4) * 6.2, radius: PLATFORM_RADIUS,
        color: ['#ed5969', '#49b8ed', '#f2b134', '#188846'][i]!
    }))
};
const CONTACT_RADIUS = gauntletArena.garlandWidth / 2 + gauntletArena.playerRadius;
const onPlatform = (data: GauntletState, id: string, point: ArenaPoint): boolean => {
    const platform = gauntletArena.platforms[data.platforms[id]!];
    return !!platform && Math.hypot(point.x - platform.x, point.z - platform.z)
        <= platform.radius - gauntletArena.playerRadius + 1e-8;
};
const state = (round: Round): GauntletState => round.data as GauntletState;
const polarAngle = (point: ArenaPoint): number => (Math.atan2(point.z, point.x) + TAU) % TAU;
const sweepAngle = (data: GauntletState, now: number): number => {
    const seconds = Math.max(0, now - data.startedAt) / 1000;
    return INITIAL_SPEED * seconds + ACCELERATION * seconds * seconds / 2;
};
const timeAtAngle = (data: GauntletState, angle: number): number =>
    data.startedAt + 2 * angle / (INITIAL_SPEED + Math.sqrt(INITIAL_SPEED ** 2 + 2 * ACCELERATION * angle)) * 1000;
const protectedAt = (data: GauntletState, id: string, now: number): boolean => {
    const at = data.jumps[id];
    return at !== undefined && now >= at + 100 && now <= at + JUMP_MS - 100;
};
const jumpReadyAt = (data: GauntletState, id: string): number =>
    Math.max(data.startedAt, data.jumps[id] === undefined ? data.startedAt : data.jumps[id] + COOLDOWN_MS);
const canJump = (data: GauntletState, id: string, now: number): boolean => now >= jumpReadyAt(data, id);
const canBufferJump = (data: GauntletState, id: string, now: number): boolean => jumpReadyAt(data, id) - now <= JUMP_BUFFER_MS;
const pathDistance = (from: ArenaPoint, to: ArenaPoint, obstacle: ArenaPoint): number => {
    const dx = to.x - from.x, dz = to.z - from.z, length = dx * dx + dz * dz;
    const t = length ? Math.max(0, Math.min(1, ((obstacle.x - from.x) * dx + (obstacle.z - from.z) * dz) / length)) : 0;
    return Math.hypot(from.x + t * dx - obstacle.x, from.z + t * dz - obstacle.z);
};

// Use the full swept arc, including wraparound and delayed host ticks.
function nextContact(data: GauntletState, id: string, from: number, to: number): number | null {
    const point = data.positions[id]!, halfWidth = Math.asin(CONTACT_RADIUS / Math.hypot(point.x, point.z));
    const center = polarAngle(point), startAngle = sweepAngle(data, from), endAngle = sweepAngle(data, to);
    let cycle = Math.ceil((startAngle - center - halfWidth) / TAU);
    while (center + cycle * TAU - halfWidth <= endAngle) {
        const enter = Math.max(from, timeAtAngle(data, Math.max(0, center + cycle * TAU - halfWidth)));
        const exit = Math.min(to, timeAtAngle(data, Math.max(0, center + cycle * TAU + halfWidth)));
        if (enter <= exit) {
            if (!protectedAt(data, id, enter)) return enter;
            const landing = data.jumps[id]! + JUMP_MS - 100 + .001;
            if (landing <= exit) return landing;
        }
        cycle++;
    }
    return null;
}

function knockOff(data: GauntletState, id: string, at: number): void {
    data.knocked[id] = { ...data.positions[id]!, at };
    data.alive = data.alive.filter((player) => player !== id);
}

function result(round: Round, data: GauntletState): NonNullable<ReturnType<NonNullable<GamePlugin['tick']>>> {
    data.finished = data.alive.length <= 1;
    if (!data.finished) return { round: { ...round, data } };
    const lastHit = Math.max(...Object.values(data.knocked).map((hit) => hit.at));
    data.winners = data.alive.length ? [...data.alive] : data.order.filter((id) => data.knocked[id]!.at === lastHit);
    return {
        round: { ...round, data },
        awards: Object.fromEntries(data.order.map((id) => [id, data.winners.includes(id) ? data.winners.length === 1 ? 5 : 2 : 1])),
        placements: rankCompetitors(data.order.map((id) => ({
            players: [id], value: data.winners.includes(id) ? Infinity : data.knocked[id]!.at
        })))
    };
}

function advance(round: Round, now: number): ReturnType<NonNullable<GamePlugin['tick']>> {
    const previous = state(round);
    if (previous.finished || now <= previous.updatedAt || now < previous.startedAt) return null;
    const data = { ...previous, knocked: { ...previous.knocked } };
    const contacts = data.alive.flatMap((id) => {
        const at = nextContact(data, id, Math.max(data.startedAt, data.updatedAt), now);
        return at === null ? [] : [{ id, at }];
    }).sort((a, b) => a.at - b.at);
    for (let i = 0; i < contacts.length;) {
        const at = contacts[i]!.at;
        do {
            knockOff(data, contacts[i]!.id, at);
            i++;
        } while (i < contacts.length && Math.abs(contacts[i]!.at - at) < .001);
        if (data.alive.length <= 1) {
            data.updatedAt = at;
            return result(round, data);
        }
    }
    data.updatedAt = now;
    return result(round, data);
}

function crossesBar(from: ArenaPoint, to: ArenaPoint, angle: number): boolean {
    const radius = gauntletArena.garlandLength;
    const end = { x: Math.cos(angle) * radius, z: Math.sin(angle) * radius };
    if (pathDistance({ x: 0, z: 0 }, end, from) <= CONTACT_RADIUS || pathDistance({ x: 0, z: 0 }, end, to) <= CONTACT_RADIUS) return true;
    const a = from.z * end.x - from.x * end.z, b = to.z * end.x - to.x * end.z;
    if (a * b >= 0) return false;
    const t = a / (a - b), x = from.x + t * (to.x - from.x), z = from.z + t * (to.z - from.z);
    const projection = (x * end.x + z * end.z) / (radius * radius);
    return projection >= 0 && projection <= 1;
}

function GauntletView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const [now, setNow] = useState(() => Date.now()), [error, setError] = useState('');
    const [predictedJumpAt, setPredictedJumpAt] = useState<number | null>(null);
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 30);
        return () => { clearInterval(timer); };
    }, []);
    const hostNow = now - hostClockOffset, active = !data.finished && data.alive.includes(playerId);
    const rotating = hostNow >= data.startedAt, angle = sweepAngle(data, data.finished ? data.updatedAt : hostNow);
    const countdown = Math.max(0, Math.ceil((data.startedAt - hostNow) / 1000));
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const readyAt = Math.max(jumpReadyAt(data, playerId), predictedJumpAt === null ? Number.NEGATIVE_INFINITY : predictedJumpAt + COOLDOWN_MS);
    const canInputJump = readyAt - hostNow <= JUMP_BUFFER_MS;
    const jump = (): void => {
        if (!active || !canInputJump) return;
        const at = Math.max(hostNow, readyAt);
        setPredictedJumpAt(at); setError(''); send({ jump: true });
    };
    const jumpRef = useRef(jump);
    useEffect(() => { jumpRef.current = jump; }, [jump]);
    useEffect(() => {
        const keydown = (event: KeyboardEvent): void => {
            if ((event.code === 'Space' || event.key === 'ArrowUp') && active) {
                event.preventDefault(); event.stopPropagation(); jumpRef.current();
            }
        };
        window.addEventListener('keydown', keydown, true);
        return () => { window.removeEventListener('keydown', keydown, true); };
    }, [active]);
    if (!data.order.includes(playerId)) return <p>This contest is underway. You can play in the next game.</p>;
    return <section className="gauntlet-game">
        <p>Players are randomly spread evenly across four ice floes in the water, regardless of tournament teams. Floes are starting positions, not teams: everyone competes individually. Drag to move around your floe; tap or press Space/ArrowUp to jump over the garland. Use the big Jump button for quick jumps. The garland starts slowly and gets faster. Stay on the ice longer than everyone else!</p>
        <p><strong>{data.alive.length} / {data.order.length} standing</strong></p>
        <div className="gauntlet-arena">
        <PartyArena players={players} label="Garland Gauntlet four-platform rotating arena" playerId={playerId} size={10} walking platforms={gauntletArena.platforms}
            tapOnPointerDown onTap={active ? jump : undefined}
            onMove={active ? (move) => {
                if (!Number.isFinite(move.x) || !Number.isFinite(move.z) || !onPlatform(data, playerId, move)) { setError('Stay on your assigned platform.'); return; }
                const from = data.positions[playerId]!, distance = Math.hypot(move.x - from.x, move.z - from.z);
                const step = Math.min(distance, 1.4, Math.max(0, hostNow - data.movedAt[playerId]! - 20) * .006);
                if (step < .01) return;
                const to = { x: from.x + (move.x - from.x) / distance * step, z: from.z + (move.z - from.z) / distance * step };
                if (data.alive.some((id) => id !== playerId && pathDistance(from, to, data.positions[id]!) < gauntletArena.playerRadius * 2)) { setError('Another penguin blocks that path.'); return; }
                setError(''); send({ move: to });
            } : undefined}
            actors={data.order.map((id, index) => {
                const hit = data.knocked[id], point = data.positions[id]!;
                const prediction = id === playerId && predictedJumpAt !== null && hostNow < predictedJumpAt + JUMP_MS ? predictedJumpAt : undefined;
                const jumpAt = Math.max(data.jumps[id] ?? Number.NEGATIVE_INFINITY, prediction ?? Number.NEGATIVE_INFINITY);
                const elapsed = Number.isFinite(jumpAt) ? hostNow - jumpAt : JUMP_MS;
                const flight = hit ? Math.max(0, Math.min(1.3, (hostNow - hit.at) / 1000)) : 0;
                const radius = Math.hypot(point.x, point.z);
                return { id, x: point.x + flight * (point.x * 14 - point.z * 6) / radius,
                    z: point.z + flight * (point.z * 14 + point.x * 6) / radius,
                    label: name(id), color: `hsl(${index / data.order.length * 360}, 65%, 55%)`,
                    y: hit ? 4 * flight - 14 * flight * flight : elapsed >= 0 && elapsed < JUMP_MS ? 1.8 * Math.sin(Math.PI * elapsed / JUMP_MS) : 0 };
            })}
            props={[{ id: 'center-pole', kind: 'pole', x: 0, z: 0, height: 2.5, width: 1, depth: 1, color: '#9a6142' }]}
            lines={[{ id: 'rotating-garland', kind: 'garland', width: gauntletArena.garlandWidth,
                from: { x: 0, z: 0 }, to: { x: Math.cos(angle) * gauntletArena.garlandLength, z: Math.sin(angle) * gauntletArena.garlandLength },
                y: .45, color: '#188846' }]} />
            {countdown > 0 && !data.finished && <div className="gauntlet-countdown" role="timer" aria-live="polite" aria-label={`Game starts in ${countdown} seconds`}>
                <span>Get ready!</span><strong>{countdown}</strong>
            </div>}
        </div>
        {error && <p role="alert">{error}</p>}
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'You tie!' : `${data.winners.map(name).join(' and ')} wins!`}</p>
            : !active ? <p role="status">The garland knocked you off. Cheer on the remaining penguins!</p>
                : <><p className="gauntlet-signal" role="status"><strong>{rotating ? 'Jump over the garland!' : 'Get into position!'}</strong>
                    {!rotating && ` ${countdown}s`}</p>
                    <div className="gauntlet-controls" style={{ justifyContent: 'center' }}><button type="button" aria-label="Jump over the garland" disabled={!canInputJump}
                        onPointerDown={(event) => { event.preventDefault(); jump(); }}
                        style={{ width: 96, height: 96, minHeight: 96, borderRadius: '50%', flex: '0 0 96px', touchAction: 'none', padding: 0, fontSize: '1.25rem', fontWeight: 800 }}>Jump</button></div>
                    <p>Jumps last 0.9 seconds. Land and recover before jumping again.</p></>}
    </section>;
}

export const garlandGauntlet: GamePlugin = {
    instructions: 'Get ready during the countdown. Move around your floe and tap the arena, press Space/ArrowUp, or use Jump to hop over the slow-starting garland. Stay on the ice longest!',
    id: 'garland-gauntlet', name: 'Garland Gauntlet', previewPlayerCount: 12,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Garland Gauntlet needs 2 to 12 different players.');
        const order = shufflePlayers(ids), now = Date.now();
        return { id: crypto.randomUUID(), gameId: 'garland-gauntlet', data: {
            order, alive: [...order], platforms: Object.fromEntries(order.map((id, i) => [id, i % 4])),
            positions: Object.fromEntries(order.map((id, i) => {
                const platform = gauntletArena.platforms[i % 4]!;
                const count = Math.ceil((order.length - i % 4) / 4), slot = Math.floor(i / 4);
                if (count === 3) {
                    const angle = Math.atan2(platform.z, platform.x) + slot * TAU / 3;
                    return [id, { x: platform.x + Math.cos(angle) * 1.1, z: platform.z + Math.sin(angle) * 1.1 }];
                }
                const offset = (slot - (count - 1) / 2) * 1.2;
                return [id, { x: platform.x - platform.z / 6.2 * offset, z: platform.z + platform.x / 6.2 * offset }];
            })), movedAt: Object.fromEntries(order.map((id) => [id, now - 500])),
            jumps: {}, knocked: {}, startedAt: now + READY_MS, updatedAt: now, finished: false, winners: []
        } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const previous = state(round), now = Date.now();
        if (previous.finished || !previous.alive.includes(playerId) || typeof action !== 'object' || action === null) return null;
        const advanced = advance(round, now), current = advanced?.round ?? round, data = state(current);
        if (data.finished || !data.alive.includes(playerId)) return advanced ? { ...advanced, points: 0 } : null;
        if ('move' in action) {
            const point = action.move;
            if (!point || typeof point !== 'object' || !('x' in point) || !('z' in point)
                || typeof point.x !== 'number' || typeof point.z !== 'number' || !Number.isFinite(point.x) || !Number.isFinite(point.z)
                || !onPlatform(data, playerId, { x: point.x, z: point.z })) return null;
            const target = { x: point.x, z: point.z }, from = data.positions[playerId]!;
            const distance = Math.hypot(point.x - from.x, point.z - from.z);
            if (distance < .01 || distance > Math.min(1.5, Math.max(0, now - data.movedAt[playerId]!) * .006)
                || data.alive.some((id) => id !== playerId && pathDistance(from, target, data.positions[id]!) < gauntletArena.playerRadius * 2)) return null;
            const next = { ...data, positions: { ...data.positions, [playerId]: target }, movedAt: { ...data.movedAt, [playerId]: now }, knocked: { ...data.knocked } };
            if (now >= data.startedAt && !protectedAt(data, playerId, now) && crossesBar(from, target, sweepAngle(data, now))) knockOff(next, playerId, now);
            return { ...result(current, next), points: 0 };
        }
        if (!('jump' in action) || action.jump !== true || !canBufferJump(data, playerId, now)) return null;
        const at = Math.max(now, jumpReadyAt(data, playerId));
        return { round: { ...current, data: { ...data, jumps: { ...data.jumps, [playerId]: at } } }, points: 0 };
    },
    tick: advance,
    previewBotAction: (round, id) => {
        const data = state(round), now = Date.now();
        if (data.finished || !data.alive.includes(id) || !canJump(data, id, now)) return null;
        const contact = nextContact({ ...data, jumps: {} }, id, now, now + 450);
        return contact !== null && contact - now >= 150 ? { jump: true } : null;
    },
    PlayerView: GauntletView
};
