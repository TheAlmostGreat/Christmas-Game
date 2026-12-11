import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { AvatarPortrait } from './AvatarPortrait';
import { avatarName } from './avatars';
import { LobbyCharacter } from './LobbyCharacter';
import { LOBBY_WIDTH, podiumX, type LobbyInput, type LobbyPosition } from './lobbyPhysics';
import type { LobbyCommand } from './lobbyMovement';
import { useLobbyMovement } from './useLobbyMovement';
import type { Player } from './types';
import '../styles/north-pole-lobby.css';

const idle: LobbyInput = { left: false, right: false, jump: false };
export default function NorthPoleLobby({ players, scorePlayers = players, positions, playerId, snapshotTime, send, podium, fightOffer, children }: {
    players: readonly Player[]; positions: Record<string, LobbyPosition>; playerId?: string; snapshotTime?: number | undefined; send: (commands: readonly LobbyCommand[]) => void;
    scorePlayers?: readonly Player[];
    podium?: ReactNode; fightOffer?: { opponentName: string; accepted: boolean; onAccept: () => void }; children?: ReactNode;
}): React.ReactNode {
    const input = useRef<LobbyInput>(idle);
    const [initialPositions] = useState(positions);
    const { viewport, world, characters, sprites, waiting } = useLobbyMovement({ players, positions, playerId, snapshotTime, input, send });
    useEffect(() => {
        if (!playerId) return;
        const update = (key: keyof LobbyInput, value: boolean): void => {
            if (input.current[key] === value) return;
            input.current = { ...input.current, [key]: value };
        };
        const handle = (event: KeyboardEvent, down: boolean): void => {
            const key = event.key.toLowerCase();
            const field = key === 'arrowleft' || key === 'a' ? 'left' : key === 'arrowright' || key === 'd' ? 'right'
                : key === 'arrowup' || key === 'w' || key === ' ' ? 'jump' : null;
            if (!field || (down && event.target instanceof HTMLElement && /^(INPUT|SELECT|TEXTAREA|BUTTON)$/.test(event.target.tagName))) return;
            event.preventDefault(); update(field, down);
        };
        const down = (event: KeyboardEvent): void => { handle(event, true); };
        const up = (event: KeyboardEvent): void => { handle(event, false); };
        const reset = (): void => { input.current = idle; };
        window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', reset);
        document.addEventListener('visibilitychange', reset);
        return () => { window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', reset); document.removeEventListener('visibilitychange', reset); reset(); };
    }, [playerId]);
    function button(key: keyof LobbyInput, value: boolean): void {
        input.current = { ...input.current, [key]: value };
    }
    const connected = players.filter((player) => player.connected);
    const localPlayer = players.find((player) => player.id === playerId);
    const teamScores = new Map<string, number>();
    for (const player of scorePlayers) {
        const id = player.teamId ?? player.id;
        teamScores.set(id, (teamScores.get(id) ?? 0) + player.score);
    }
    return <>
        {localPlayer && <section className="north-pole-player card" aria-label="Your selected character">
            <AvatarPortrait avatarId={localPlayer.avatarId} className="north-pole-portrait" />
            <div><span className="eyebrow">YOUR CHARACTER</span><h2>{avatarName(localPlayer.avatarId)}</h2><p>{localPlayer.name}</p></div>
        </section>}
        <section className="north-pole card" aria-label="North Pole waiting room">
            <div className="north-pole-heading"><div><span className="badge green">THE NORTH POLE</span><h2>Waiting room</h2></div><p>{playerId ? 'Move with ← → or A / D. Jump with ↑, W or Space!' : 'Watch the players gather for the next game.'}</p></div>
            {podium}
            {waiting && playerId && <p role="status">Waiting for the host to catch up with movement...</p>}
            <div className="north-pole-viewport" ref={viewport}>
                <div className="north-pole-world" ref={world} style={{ width: LOBBY_WIDTH,
                    backgroundImage: `url("${import.meta.env.BASE_URL}north-pole-lobby.svg")` }}>
                    <div className="north-pole-sign">NORTH POLE <span>✦</span> GAME NIGHT</div>
                    {connected.map((player, index) => <div key={`podium-${player.id}`} className="north-pole-podium" style={{ left: podiumX(index) }}><strong>{player.name}</strong><span>{teamScores.get(player.teamId ?? player.id) ?? player.score} pts</span></div>)}
                    {connected.map((player, index) => {
                        const position = initialPositions[player.id] ?? { x: podiumX(index), y: 0 };
                        return <div key={player.id} ref={(element) => { if (element) characters.current.set(player.id, element); else characters.current.delete(player.id); }}
                            className={`north-pole-character${player.id === playerId ? ' is-you' : ''}`} style={{ transform: `translate3d(${position.x}px, ${-position.y}px, 0)` }}>
                            <LobbyCharacter avatarId={player.avatarId} position={position} ref={(element) => { if (element) sprites.current.set(player.id, element); else sprites.current.delete(player.id); }} />
                            <span>{player.name}{player.id === playerId ? ' (you)' : ''}</span>
                        </div>;
                    })}
                </div>
            </div>
            {playerId && <div className="north-pole-controls" aria-label="Movement controls">{(['left', 'jump', 'right'] as const).map((key) => <button key={key} type="button" className="secondary" aria-label={key === 'jump' ? 'Jump' : `Move ${key}`} onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); button(key, true); }} onPointerUp={() => { button(key, false); }} onPointerCancel={() => { button(key, false); }} onLostPointerCapture={() => { button(key, false); }}>{key === 'left' ? '◀' : key === 'right' ? '▶' : 'JUMP'}</button>)}
                {fightOffer && <button type="button" disabled={fightOffer.accepted} onClick={fightOffer.onAccept}>{fightOffer.accepted ? `Waiting for ${fightOffer.opponentName}…` : 'Fight?'}</button>}
            </div>}
            {fightOffer && !fightOffer.accepted && <p className="north-pole-fight-hint">Tied with {fightOffer.opponentName}. One player on each side must agree; the players who accept fight first.</p>}
            {children}
        </section>
    </>;
}
