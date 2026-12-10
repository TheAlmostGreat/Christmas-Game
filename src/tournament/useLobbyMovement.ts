import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { LOBBY_SEND_MS, LobbyInterpolation, LobbyPrediction, type LobbyCommand } from './lobbyMovement';
import { LOBBY_STEP, podiumX, type LobbyInput, type LobbyPosition } from './lobbyPhysics';
import type { Player } from './types';

export function useLobbyMovement(options: {
    players: readonly Player[];
    positions: Record<string, LobbyPosition>;
    playerId: string | undefined;
    snapshotTime: number | undefined;
    input: RefObject<LobbyInput>;
    send: (commands: readonly LobbyCommand[]) => void;
}) {
    const viewport = useRef<HTMLDivElement>(null);
    const world = useRef<HTMLDivElement>(null);
    const characters = useRef(new Map<string, HTMLDivElement>());
    const sprites = useRef(new Map<string, HTMLDivElement>());
    const latest = useRef(options);
    const [waiting, setWaiting] = useState(false);
    const waitingRef = useRef(false);
    useLayoutEffect(() => { latest.current = options; }, [options]);
    useLayoutEffect(() => {
        const element = viewport.current;
        const scene = world.current;
        if (!element || !scene) return;
        const playerId = options.playerId;
        const interpolation = new LobbyInterpolation();
        const connected = latest.current.players.filter((player) => player.connected);
        const prediction = playerId ? new LobbyPrediction(latest.current.positions[playerId]
            ?? { x: podiumX(Math.max(0, connected.findIndex((player) => player.id === playerId))), y: 0 }) : undefined;
        let lastPositions: Record<string, LobbyPosition> | undefined;
        let lastSnapshot: number | undefined;
        let width = element.clientWidth;
        const observer = new ResizeObserver(() => { width = element.clientWidth; });
        observer.observe(element);
        let animation = 0, last = performance.now(), accumulator = 0, lastSent = -Infinity;
        let lastInput = '';
        const flush = (now: number): void => {
            if (!prediction?.pending.length) return;
            latest.current.send(prediction.pending);
            lastSent = now;
        };
        const onVisibility = (): void => {
            if (document.hidden) flush(performance.now());
            last = performance.now(); accumulator = 0;
        };
        document.addEventListener('visibilitychange', onVisibility);
        const frame = (now: number): void => {
            const current = latest.current;
            const elapsed = Math.max(0, Math.min(.1, (now - last) / 1000));
            last = now;
            const supports = current.players.filter((player) => player.connected && player.id !== playerId)
                .flatMap((player) => current.positions[player.id] ? [current.positions[player.id]!] : []);
            if (current.positions !== lastPositions || current.snapshotTime !== lastSnapshot) {
                interpolation.push(current.positions, current.snapshotTime ?? now, now);
                const position = playerId ? current.positions[playerId] : undefined;
                if (position) prediction?.reconcile(position, supports);
                lastPositions = current.positions; lastSnapshot = current.snapshotTime;
            }
            const positions = interpolation.sample(now);
            if (prediction && playerId) {
                accumulator += elapsed;
                while (accumulator + 1e-9 >= LOBBY_STEP) {
                    prediction.step(current.input.current, supports);
                    accumulator -= LOBBY_STEP;
                }
                positions[playerId] = prediction.display(elapsed, accumulator);
                const inputKey = `${Number(current.input.current.left)}${Number(current.input.current.right)}${Number(current.input.current.jump)}`;
                if (inputKey !== lastInput || now - lastSent >= LOBBY_SEND_MS) flush(now);
                lastInput = inputKey;
            }
            const stalled = prediction?.stalled ?? false;
            if (stalled !== waitingRef.current) { waitingRef.current = stalled; setWaiting(stalled); }
            const players = current.players.filter((player) => player.connected);
            const focusId = playerId ?? players[0]?.id;
            const focus = focusId ? positions[focusId]?.x ?? podiumX(Math.max(0, players.findIndex((player) => player.id === focusId))) : podiumX(0);
            scene.style.transform = `translate3d(${width / 2 - focus}px, 0, 0)`;
            players.forEach((player, index) => {
                const position = positions[player.id] ?? { x: podiumX(index), y: 0 };
                const character = characters.current.get(player.id);
                const sprite = sprites.current.get(player.id);
                const visible = Math.abs(position.x - focus) < width / 2 + 100;
                if (character) {
                    character.style.visibility = visible ? 'visible' : 'hidden';
                    if (visible) character.style.transform = `translate3d(${position.x}px, ${-position.y}px, 0)`;
                }
                if (sprite) sprite.style.animationPlayState = visible ? 'running' : 'paused';
                if (!visible) return;
                if (sprite && player.avatarId) {
                    const pose = position.grounded === false ? 'jumping' : position.moving ? 'running' : 'standing';
                    const className = `lobby-sprite ${pose} ${position.facing === -1 ? 'facing-left' : 'facing-right'}`;
                    if (sprite.className !== className) sprite.className = className;
                }
            });
            animation = requestAnimationFrame(frame);
        };
        animation = requestAnimationFrame(frame);
        return () => {
            cancelAnimationFrame(animation); observer.disconnect();
            document.removeEventListener('visibilitychange', onVisibility);
        };
    }, [options.playerId]);
    return { viewport, world, characters, sprites, waiting };
}
