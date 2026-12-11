import { useCallback, useEffect, useRef, useState } from 'react';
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
    jumps: Record<string, number>;
    knocked: Record<string, Knockback>;
    startedAt: number;
    updatedAt: number;
    finished: boolean;
    winners: string[];
}

const READY_MS = 10_000, JUMP_MS = 900, COOLDOWN_MS = 1_100;
const TAU = Math.PI * 2, INITIAL_SPEED = TAU / 12, ACCELERATION = .08, PLATFORM_RADIUS = 3.2;
export const gauntletArena = {
    playerRadius: .55, garlandLength: 10, garlandWidth: .8,
    platforms: Array.from({ length: 4 }, (_, i) => ({
        id: `platform-${i}`, x: Math.cos(Math.PI / 4 + i * TAU / 4) * 6.2,
        z: Math.sin(Math.PI / 4 + i * TAU / 4) * 6.2, radius: PLATFORM_RADIUS,
        color: ['#ed5969', '#49b8ed', '#f2b134', '#188846'][i]!
    }))
};
const CONTACT_RADIUS = gauntletArena.garlandWidth / 2 + gauntletArena.playerRadius;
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
const canJump = (data: GauntletState, id: string, now: number): boolean =>
    now >= data.startedAt && (data.jumps[id] === undefined || now >= data.jumps[id] + COOLDOWN_MS);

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

function GauntletView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const [now, setNow] = useState(() => Date.now());
    const [request, setRequest] = useState({ roundId: round.id, at: -Infinity });
    const lastRequest = useRef({ roundId: round.id, at: -Infinity });
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 30);
        return () => { clearInterval(timer); };
    }, []);
    const hostNow = now - hostClockOffset, active = !data.finished && data.alive.includes(playerId);
    const rotating = hostNow >= data.startedAt, angle = sweepAngle(data, data.finished ? data.updatedAt : hostNow);
    const countdown = Math.max(0, Math.ceil((data.startedAt - hostNow) / 1000));
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const jump = useCallback((): void => {
        const at = Date.now() - hostClockOffset;
        if (!active || !canJump(data, playerId, at)
            || (lastRequest.current.roundId === round.id && at < lastRequest.current.at + COOLDOWN_MS)) return;
        lastRequest.current = { roundId: round.id, at };
        setRequest(lastRequest.current);
        setNow(Date.now());
        send({ jump: true });
    }, [active, data, hostClockOffset, round.id, send]);
    const pointerJump = (event: React.PointerEvent): void => {
        if (!event.isPrimary || event.button !== 0) return;
        event.preventDefault();
        jump();
    };
    const keyJump = (event: React.KeyboardEvent): void => {
        if (![' ', 'ArrowUp', 'w', 'W'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey) return;
        event.preventDefault();
        if (!event.repeat) jump();
    };
    const recovering = !canJump(data, playerId, hostNow)
        || (request.roundId === round.id && hostNow < request.at + COOLDOWN_MS);
    if (!data.order.includes(playerId)) return <p>This contest is underway. You can play in the next game.</p>;
    return <section className="gauntlet-game">
        <p>Jump just before the garland reaches your feet! Press Jump, touch the arena, or focus the arena and press Space, Up or W.</p>
        <p><strong>{data.alive.length} / {data.order.length} standing</strong></p>
        <div className="gauntlet-play" onKeyDown={keyJump}>
        <div className="gauntlet-arena" onPointerDownCapture={pointerJump}>
        <PartyArena players={players} label="Garland Gauntlet four-platform rotating arena" playerId={playerId} size={10} platforms={gauntletArena.platforms}
            actors={data.order.map((id, index) => {
                const hit = data.knocked[id], point = data.positions[id]!;
                const localJump = id === playerId && request.roundId === round.id ? request.at : -Infinity;
                const jumpAt = Math.max(data.jumps[id] ?? -Infinity, localJump);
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
        {active && <div className="gauntlet-controls"><button type="button" disabled={recovering}
            onPointerDown={pointerJump} onClick={(event) => { if (event.detail === 0) jump(); }}>Jump</button></div>}
        </div>
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'You tie!' : `${data.winners.map(name).join(' and ')} wins!`}</p>
            : !active ? <p role="status">The garland knocked you off. Cheer on the remaining penguins!</p>
                : <><p className="gauntlet-signal" role="status"><strong>{rotating ? 'Jump over the garland!' : 'Get ready to jump!'}</strong>
                    {!rotating && ` ${countdown}s`}</p>
                    <p>Jumps last 0.9 seconds. Land and recover before jumping again.</p></>}
        <p>Players are randomly spread evenly across four ice floes in the water, regardless of tournament teams. Floes are starting positions, not teams: everyone competes individually. Stay in your spot: there is no walking or joystick in this jumping-only game. The garland sweeps every floe continuously and gets faster. A hit launches you off. Last penguin standing wins!</p>
    </section>;
}

export const garlandGauntlet: GamePlugin = {
    instructions: 'Press Jump, touch the arena, or use Space, Up or W to jump over the garland. There is no walking. Stay on your floe longer than the other players.',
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
            })),
            jumps: {}, knocked: {}, startedAt: now + READY_MS, updatedAt: now, finished: false, winners: []
        } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const previous = state(round), now = Date.now();
        if (previous.finished || !previous.alive.includes(playerId) || typeof action !== 'object' || action === null) return null;
        if (!('jump' in action) || action.jump !== true || 'move' in action) return null;
        const advanced = advance(round, now), current = advanced?.round ?? round, data = state(current);
        if (data.finished || !data.alive.includes(playerId)) return advanced ? { ...advanced, points: 0 } : null;
        if (!canJump(data, playerId, now)) return null;
        return { round: { ...current, data: { ...data, jumps: { ...data.jumps, [playerId]: now } } }, points: 0 };
    },
    tick: advance,
    previewBotAction: (round, id) => {
        const data = state(round), now = Date.now();
        if (data.finished || !data.alive.includes(id) || !canJump(data, id, now)) return null;
        const contact = nextContact({ ...data, jumps: {} }, id, now, now + 250);
        return contact !== null && contact - now >= 150 ? { jump: true } : null;
    },
    PlayerView: GauntletView
};
