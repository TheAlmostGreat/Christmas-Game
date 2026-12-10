import { useEffect, useRef, useState } from 'react';
import { AvatarPortrait } from './AvatarPortrait';
import { avatarLooks } from './avatarLooks';
import { createIceChipperScene, type IceChipperScene } from './iceChipperScene';
import { shufflePlayers } from './partyArt';
import { rankCompetitors } from './scoring';
import type { GamePlugin, Placements, PlayerGameProps, Round } from './types';
import '../styles/ice-chipper.css';

export const ICE_TAPS = 200;
export const ROUND_MS = 60_000;
export const READY_MS = 3_000;
/** Host-side ceiling on accepted taps, generous for fast human tapping while rejecting scripted floods. */
export const MAX_TAPS_PER_SECOND = 15;
const SEND_MS = 350;

export interface ChipperState {
    order: string[];
    /** Accepted taps per player. */
    hits: Record<string, number>;
    startsAt: number;
    endsAt: number;
    finished: boolean;
    finishedAt: number | null;
    winners: string[];
}

const state = (round: Round): ChipperState => round.data as ChipperState;
export const remainingPercent = (hits: number): number => Math.max(0, ICE_TAPS - hits) / ICE_TAPS * 100;
const percentLabel = (hits: number): string => `${Number.isInteger(remainingPercent(hits)) ? remainingPercent(hits) : remainingPercent(hits).toFixed(1)}%`;

function finish(round: Round, data: ChipperState, hits: Record<string, number>, now: number): { round: Round; placements: Placements } {
    const best = Math.max(...data.order.map((id) => hits[id]!));
    const winners = data.order.filter((id) => hits[id] === best);
    return { round: { ...round, data: { ...data, hits, finished: true, finishedAt: Math.min(now, data.endsAt), winners } },
        placements: rankCompetitors(data.order.map((id) => ({ players: [id], value: hits[id]! }))) };
}

function ChipperView({ round, playerId, players, player, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const serverHits = Object.hasOwn(data.hits, playerId) ? data.hits[playerId]! : 0;
    const mount = useRef<HTMLDivElement>(null);
    const scene = useRef<IceChipperScene | null>(null);
    const local = useRef(serverHits), lastSent = useRef(0);
    const [localHits, setLocalHits] = useState(serverHits);
    const [now, setNow] = useState(() => Date.now());
    const [error, setError] = useState('');
    const [bump, setBump] = useState(0);
    const latest = useRef({ data, serverHits, hostClockOffset, send });
    useEffect(() => { latest.current = { data, serverHits, hostClockOffset, send }; });
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 100);
        return () => { clearInterval(timer); };
    }, []);

    const me = players?.find((item) => item.id === playerId) ?? player;
    const look = me?.avatarId ? avatarLooks[me.avatarId] : undefined;
    const joined = Object.hasOwn(data.hits, playerId);

    const flush = (force = false): void => {
        const current = latest.current;
        if (current.data.finished || local.current <= current.serverHits) return;
        if (!force && Date.now() - lastSent.current < SEND_MS) return;
        lastSent.current = Date.now();
        current.send({ hits: local.current });
    };
    const tap = (at?: { clientX: number; clientY: number }): void => {
        const current = latest.current, hostNow = Date.now() - current.hostClockOffset;
        if (current.data.finished || hostNow < current.data.startsAt || hostNow >= current.data.endsAt) return;
        const hits = Math.max(local.current, current.serverHits);
        if (hits >= ICE_TAPS) return;
        local.current = hits + 1;
        setLocalHits(local.current); setBump((value) => value + 1);
        scene.current?.strike(at);
        scene.current?.setRemaining(1 - local.current / ICE_TAPS);
        if (local.current >= ICE_TAPS) { scene.current?.shatter(); flush(true); }
        if ('vibrate' in navigator) navigator.vibrate(8);
    };
    const tapRef = useRef(tap);
    useEffect(() => { tapRef.current = tap; });
    useEffect(() => {
        const timer = window.setInterval(() => { flush(); }, 100);
        return () => { clearInterval(timer); };
    }, []);

    useEffect(() => {
        const container = mount.current;
        if (!container || !joined) return;
        let disposed = false;
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        void import('three').then((THREE) => {
            if (disposed) return;
            scene.current = createIceChipperScene(THREE, container, {
                seed: `${round.id}:${playerId}`, chipped: Math.max(local.current, latest.current.serverHits) / ICE_TAPS,
                outfit: look?.outfit ?? '#D7263D', skin: look?.skin ?? '#DFAD91', reducedMotion,
                onContextLost: () => { setError('The graphics context was lost. Reload this game to restore it.'); }
            });
        }).catch((caught: unknown) => {
            if (!disposed) setError(caught instanceof Error ? caught.message : 'The 3D iceberg could not start.');
        });
        const down = (event: PointerEvent): void => {
            if (event.button !== 0) return;
            event.preventDefault(); container.focus();
            tapRef.current({ clientX: event.clientX, clientY: event.clientY });
        };
        const key = (event: KeyboardEvent): void => {
            if (event.key !== ' ' && event.key !== 'Enter') return;
            event.preventDefault();
            if (!event.repeat) tapRef.current();
        };
        container.addEventListener('pointerdown', down);
        container.addEventListener('keydown', key);
        return () => {
            disposed = true;
            container.removeEventListener('pointerdown', down); container.removeEventListener('keydown', key);
            scene.current?.dispose(); scene.current = null;
        };
    }, [round.id, playerId, joined, look?.outfit, look?.skin]);

    if (!joined) return <p>This contest is underway. You can play in the next game.</p>;

    const hostNow = now - hostClockOffset;
    const hits = data.finished ? serverHits : Math.max(localHits, serverHits);
    const remaining = remainingPercent(hits);
    const secondsLeft = Math.max(0, Math.ceil((data.endsAt - Math.max(data.startsAt, data.finishedAt ?? hostNow)) / 1000));
    const countdown = Math.ceil((data.startsAt - hostNow) / 1000);
    const name = (id: string): string => players?.find((item) => item.id === id)?.name ?? (id === playerId ? me?.name ?? 'You' : 'Player');
    const avatar = (id: string) => players?.find((item) => item.id === id)?.avatarId ?? (id === playerId ? me?.avatarId ?? null : null);
    const standings = [...data.order].sort((a, b) => data.hits[b]! - data.hits[a]!);
    const brokeFirst = data.finished && data.winners.some((id) => data.hits[id] === ICE_TAPS);
    const banner = data.finished
        ? data.winners.includes(playerId) ? brokeFirst ? 'You smashed it first!' : data.winners.length === 1 ? 'Time! Least ice left — you win!' : 'Time! You tie for first!'
            : brokeFirst ? `${data.winners.map(name).join(', ')} smashed theirs first!` : `Time! ${data.winners.map(name).join(', ')} wins.`
        : hits >= ICE_TAPS ? 'Smashed!' : countdown > 0 ? String(countdown) : hostNow < data.startsAt + 700 ? 'CHIP!' : '';

    return <section className="chipper-game">
        <div className="chipper-stage">
            <div ref={mount} className="chipper-scene" tabIndex={0} role="application"
                aria-label={`Your iceberg: ${percentLabel(hits)} remaining. Tap, or press Space or Enter, to swing the pickaxe.`} />
            <div className="chipper-hud" aria-hidden="true">
                <div className="chipper-topbar">
                    <span className={`chipper-timer${!data.finished && secondsLeft <= 10 && countdown <= 0 ? ' urgent' : ''}`}>⏱ {secondsLeft}s</span>
                    <span className="chipper-meter"><span style={{ width: `${remaining}%` }} /></span>
                    <span className="chipper-percent">{percentLabel(hits)}</span>
                </div>
                {banner && <div key={banner} className={`chipper-banner${data.finished ? ' final' : ''}`}>{banner}</div>}
                <div key={bump} className="chipper-avatar">
                    <AvatarPortrait avatarId={me?.avatarId ?? null} />
                    <span>{me?.name ?? 'You'}<br /><small>{hits} / {ICE_TAPS} chips</small></span>
                </div>
            </div>
        </div>
        <p className="sr-only" role="status">{banner}</p>
        {error && <p role="alert">3D rendering unavailable: {error}</p>}
        {data.finished ? <>
            <h4>Ice remaining</h4>
            <ol className="chipper-leaderboard">{standings.map((id) => <li key={id} className={id === playerId ? 'me' : undefined}>
                <span className="chipper-rank">{1 + data.order.filter((other) => data.hits[other]! > data.hits[id]!).length}.</span>
                <AvatarPortrait avatarId={avatar(id)} />
                <span className="chipper-name">{name(id)}{id === playerId ? ' (you)' : ''}</span>
                <span className="chipper-meter small"><span style={{ width: `${remainingPercent(data.hits[id]!)}%` }} /></span>
                <strong>{data.hits[id] === ICE_TAPS ? 'Smashed!' : percentLabel(data.hits[id]!)}</strong>
            </li>)}</ol>
        </> : <p className="hint">Tap the screen as fast as you can to chip away your iceberg ({ICE_TAPS} chips). First to smash it wins; when the {ROUND_MS / 1000}-second clock runs out, the least ice left wins. With a keyboard, focus the iceberg and press Space or Enter.</p>}
    </section>;
}

export const iceChipper: GamePlugin = {
    id: 'ice-chipper', name: 'Ice Chipper', previewPlayerCount: 6,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Ice Chipper needs 2 to 12 different players.');
        const order = shufflePlayers(ids), startsAt = Date.now() + READY_MS;
        return { id: crypto.randomUUID(), gameId: 'ice-chipper', data: {
            order, hits: Object.fromEntries(order.map((id) => [id, 0])), startsAt, endsAt: startsAt + ROUND_MS, finished: false, finishedAt: null, winners: []
        } satisfies ChipperState };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round), now = Date.now();
        if (data.finished || now < data.startsAt || now >= data.endsAt || !Object.hasOwn(data.hits, playerId)
            || typeof action !== 'object' || action === null || !('hits' in action)
            || typeof action.hits !== 'number' || !Number.isSafeInteger(action.hits)) return null;
        const allowed = Math.min(ICE_TAPS, Math.ceil((now - data.startsAt) / 1000 * MAX_TAPS_PER_SECOND));
        const hits = Math.min(action.hits, allowed);
        if (hits <= data.hits[playerId]!) return null;
        const next = { ...data.hits, [playerId]: hits };
        if (hits >= ICE_TAPS) return { ...finish(round, data, next, now), points: 0 };
        return { round: { ...round, data: { ...data, hits: next } }, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished || now < data.endsAt) return null;
        return finish(round, data, data.hits, now);
    },
    previewBotAction: (round, id) => {
        const data = state(round), now = Date.now(), index = data.order.indexOf(id);
        if (data.finished || now < data.startsAt || now >= data.endsAt || index < 0) return null;
        const rate = 2.2 + (index % 5) * .35;
        const target = Math.min(ICE_TAPS, Math.floor((now - data.startsAt) / 1000 * rate));
        return target > data.hits[id]! ? { hits: target } : null;
    },
    PlayerView: ChipperView
};
