import { useEffect, useRef, useState } from 'react';
import { AvatarPortrait } from './AvatarPortrait';
import { avatarName } from './avatars';
import { LobbyCharacter } from './LobbyCharacter';
import { LOBBY_WIDTH, podiumX, type LobbyInput, type LobbyPosition } from './lobbyPhysics';
import type { Player } from './types';
import '../styles/north-pole-lobby.css';

const idle: LobbyInput = { left: false, right: false, jump: false };
export default function NorthPoleLobby({ players, positions, playerId, send }: {
    players: readonly Player[]; positions: Record<string, LobbyPosition>; playerId?: string; send: (input: LobbyInput) => void;
}): React.ReactNode {
    const viewport = useRef<HTMLDivElement>(null);
    const input = useRef<LobbyInput>(idle);
    const sendRef = useRef(send);
    const [width, setWidth] = useState(700);
    useEffect(() => { sendRef.current = send; }, [send]);
    useEffect(() => {
        const element = viewport.current;
        if (!element) return;
        const observer = new ResizeObserver(() => { setWidth(element.clientWidth); });
        observer.observe(element);
        setWidth(element.clientWidth);
        return () => { observer.disconnect(); };
    }, []);
    useEffect(() => {
        if (!playerId) return;
        const update = (key: keyof LobbyInput, value: boolean): void => {
            if (input.current[key] === value) return;
            input.current = { ...input.current, [key]: value };
            sendRef.current(input.current);
        };
        const handle = (event: KeyboardEvent, down: boolean): void => {
            const key = event.key.toLowerCase();
            const field = key === 'arrowleft' || key === 'a' ? 'left' : key === 'arrowright' || key === 'd' ? 'right'
                : key === 'arrowup' || key === 'w' || key === ' ' ? 'jump' : null;
            if (!field || (event.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(event.target.tagName))) return;
            event.preventDefault(); update(field, down);
        };
        const down = (event: KeyboardEvent): void => { handle(event, true); };
        const up = (event: KeyboardEvent): void => { handle(event, false); };
        const reset = (): void => { input.current = idle; sendRef.current(idle); };
        window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', reset);
        const timer = window.setInterval(() => { sendRef.current(input.current); }, 250);
        return () => { clearInterval(timer); window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', reset); reset(); };
    }, [playerId]);
    function button(key: keyof LobbyInput, value: boolean): void {
        input.current = { ...input.current, [key]: value };
        sendRef.current(input.current);
    }
    const connected = players.filter((player) => player.connected);
    const focus = playerId ? positions[playerId]?.x ?? podiumX(Math.max(0, connected.findIndex((player) => player.id === playerId)))
        : positions[connected[0]?.id ?? '']?.x ?? podiumX(0);
    const offset = focus - width / 2;
    const localPlayer = players.find((player) => player.id === playerId);
    return <>
        {localPlayer && <section className="north-pole-player card" aria-label="Your selected character">
            <AvatarPortrait avatarId={localPlayer.avatarId} className="north-pole-portrait" />
            <div><span className="eyebrow">YOUR CHARACTER</span><h2>{avatarName(localPlayer.avatarId)}</h2><p>{localPlayer.name}</p></div>
        </section>}
        <section className="north-pole card" aria-label="North Pole waiting room">
            <div className="north-pole-heading"><div><span className="badge green">THE NORTH POLE</span><h2>Waiting room</h2></div><p>{playerId ? 'Move with ← → or A / D. Jump with ↑, W or Space!' : 'Watch the players gather for the next game.'}</p></div>
            <div className="north-pole-viewport" ref={viewport}>
                <div className="north-pole-world" style={{ width: LOBBY_WIDTH, transform: `translateX(${-offset}px)`,
                    backgroundImage: `url("${import.meta.env.BASE_URL}north-pole-lobby.svg")` }}>
                    <div className="north-pole-sign">NORTH POLE <span>✦</span> GAME NIGHT</div>
                    {connected.map((player, index) => <div key={`podium-${player.id}`} className="north-pole-podium" style={{ left: podiumX(index) }}><strong>{player.name}</strong><span>{player.score} pts</span></div>)}
                    {connected.map((player, index) => {
                        const position = positions[player.id] ?? { x: podiumX(index), y: 0 };
                        return <div key={player.id} className={`north-pole-character${player.id === playerId ? ' is-you' : ''}`} style={{ left: position.x, bottom: 56 + position.y }}><LobbyCharacter avatarId={player.avatarId} position={position} /><span>{player.name}{player.id === playerId ? ' (you)' : ''}</span></div>;
                    })}
                </div>
            </div>
            {playerId && <div className="north-pole-controls" aria-label="Movement controls">{(['left', 'jump', 'right'] as const).map((key) => <button key={key} type="button" className="secondary" aria-label={key === 'jump' ? 'Jump' : `Move ${key}`} onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); button(key, true); }} onPointerUp={() => { button(key, false); }} onPointerCancel={() => { button(key, false); }} onLostPointerCapture={() => { button(key, false); }}>{key === 'left' ? '◀' : key === 'right' ? '▶' : 'JUMP'}</button>)}</div>}
        </section>
    </>;
}
