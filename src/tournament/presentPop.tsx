import { useCallback, useEffect, useRef, useState } from 'react';
import { ArcadeJoystick, type JoystickVector } from './ArcadeJoystick';
import { shufflePlayers } from './partyArt';
import { rankCompetitors } from './scoring';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/flash-games.css';

export interface PopState {
    order: string[];
    safe: string[];
    turn: number;
    phase: 'grabbing' | 'exploding' | 'finished';
    available: number[];
    picks: Record<string, number>;
    deadline: number;
    bursts: { player: string; box: number; phrase: string }[];
    eliminated: Record<string, number>;
}

export type PresentDirection = 'up' | 'down' | 'left' | 'right';
const GRAB_MS = 10_000;
const EXPLOSION_MS = 3_000;
const GRID_COLUMNS = 4;
const phrases = ['Merry Christmas!', 'Have a blast this Christmas!', 'Sleigh you later!', 'Ho ho BOOM!'];
const state = (round: Round): PopState => round.data as PopState;
const boxesFor = (count: number): number[] => Array.from({ length: count }, (_, i) => i);

export function neighboringPresent(selected: number, direction: PresentDirection, available: readonly number[], columns = GRID_COLUMNS): number {
    const row = Math.floor(selected / columns), column = selected % columns;
    const candidates = available.filter((box) => {
        const candidateRow = Math.floor(box / columns), candidateColumn = box % columns;
        if (direction === 'up') return candidateRow < row;
        if (direction === 'down') return candidateRow > row;
        if (direction === 'left') return candidateRow === row && candidateColumn < column;
        return candidateRow === row && candidateColumn > column;
    });
    if (!candidates.length) return selected;
    return candidates.reduce((nearest, box) => {
        const bestRow = Math.floor(nearest / columns), bestColumn = nearest % columns;
        const candidateRow = Math.floor(box / columns), candidateColumn = box % columns;
        const primary = direction === 'up' || direction === 'down'
            ? Math.abs(candidateRow - row) : Math.abs(candidateColumn - column);
        const bestPrimary = direction === 'up' || direction === 'down'
            ? Math.abs(bestRow - row) : Math.abs(bestColumn - column);
        const secondary = direction === 'up' || direction === 'down'
            ? Math.abs(candidateColumn - column) : Math.abs(candidateRow - row);
        const bestSecondary = direction === 'up' || direction === 'down'
            ? Math.abs(bestColumn - column) : Math.abs(bestRow - row);
        return primary < bestPrimary || (primary === bestPrimary && secondary < bestSecondary) ? box : nearest;
    });
}

function PopView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const [clock, setClock] = useState(Date.now);
    const [selected, setSelected] = useState(data.available[0] ?? 0);
    const selectedRef = useRef(selected);
    const joystick = useRef<JoystickVector>({ x: 0, y: 0 });
    const lastDirection = useRef<PresentDirection | ''>('');
    const lastNavigation = useRef(0);
    useEffect(() => {
        const timer = window.setInterval(() => { setClock(Date.now()); }, 100);
        return () => { window.clearInterval(timer); };
    }, []);
    useEffect(() => {
        if (!data.available.includes(selectedRef.current) && data.available.length) {
            selectedRef.current = data.available[0]!;
            setSelected(selectedRef.current);
        }
    }, [data.available, data.turn]);
    const now = clock - hostClockOffset;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const active = data.phase === 'grabbing' && data.safe.includes(playerId) && now < data.deadline;
    const canGrab = active && data.picks[playerId] === undefined;
    const selectNeighbor = useCallback((direction: PresentDirection, timestamp: number): void => {
        if (!active || timestamp - lastNavigation.current < 180) return;
        lastNavigation.current = timestamp;
        const next = neighboringPresent(selectedRef.current, direction, data.available);
        if (next !== selectedRef.current) {
            selectedRef.current = next;
            setSelected(next);
        }
    }, [active, data.available]);
    const readDirection = useCallback((): PresentDirection | '' => {
        const x = joystick.current.x, y = joystick.current.y;
        const left = keyboardDirections.current.has('a') || keyboardDirections.current.has('arrowleft');
        const right = keyboardDirections.current.has('d') || keyboardDirections.current.has('arrowright');
        const up = keyboardDirections.current.has('w') || keyboardDirections.current.has('arrowup');
        const down = keyboardDirections.current.has('s') || keyboardDirections.current.has('arrowdown');
        const horizontal = Number(right) - Number(left) + x;
        const vertical = Number(down) - Number(up) + y;
        if (Math.max(Math.abs(horizontal), Math.abs(vertical)) < .35) return '';
        if (Math.abs(horizontal) > Math.abs(vertical)) return horizontal < 0 ? 'left' : 'right';
        return vertical < 0 ? 'up' : 'down';
    }, []);
    const navigate = useCallback((timestamp: number): void => {
        const direction = readDirection();
        if (!direction) { lastDirection.current = ''; lastNavigation.current = 0; return; }
        if (direction !== lastDirection.current || timestamp - lastNavigation.current >= 220) {
            lastDirection.current = direction;
            selectNeighbor(direction, timestamp);
        }
    }, [readDirection, selectNeighbor]);
    const popSelected = useCallback((): void => {
        if (canGrab && data.available.includes(selectedRef.current)) send({ turn: data.turn, box: selectedRef.current });
    }, [canGrab, data.available, data.turn, send]);
    if (!data.order.includes(playerId)) return <p>This contest is underway. You can play in the next game.</p>;
    return <section className="flash-game present-pop">
        <p>Move between the presents and pop one before time runs out. Everyone chooses together! Unclaimed gifts are assigned automatically, then some explode. Last survivor wins.</p>
        <p><strong>{data.safe.length} players left · Round {data.turn + 1} · {data.phase === 'grabbing' ? `${Math.max(0, Math.ceil((data.deadline - now) / 1000))} seconds to choose` : data.phase === 'finished' ? 'Game over' : 'Christmas confetti blast!'}</strong></p>
        <p role="status">{data.phase === 'finished' ? data.safe.includes(playerId) ? 'You win!' : `${name(data.safe[0]!)} wins!`
            : !data.safe.includes(playerId) ? 'You are out. Watch the others play!'
                : data.phase === 'exploding' ? 'Safe! Get ready for the next round.'
                    : data.picks[playerId] !== undefined ? 'Present popped! Watch the others choose.'
                        : 'Use the joystick or arrow keys to choose a present, then press POP!'}</p>
        {data.phase === 'exploding' && <p role="status">{data.bursts.map((burst) => `${name(burst.player)}: ${burst.phrase}`).join(' ')}</p>}
        <div className="present-pop__board" role="group" aria-label="Present selection board" style={{ '--present-columns': GRID_COLUMNS } as React.CSSProperties}>
            {boxesFor(data.order.length).map((box) => {
                const owner = Object.entries(data.picks).find(([, picked]) => picked === box)?.[0];
                const isSelected = selected === box && data.available.includes(box);
                return <button key={box} type="button" className={`present-pop__gift${isSelected ? ' is-selected' : ''}${owner ? ' is-claimed' : ''}`}
                    aria-label={owner ? `Present ${box + 1}, chosen by ${name(owner)}` : `Present ${box + 1}${isSelected ? ', selected' : ''}`}
                    aria-pressed={isSelected} disabled={!active || owner !== undefined}
                    onPointerDown={(event) => {
                        if (!active || owner !== undefined) return;
                        event.preventDefault();
                        selectedRef.current = box;
                        setSelected(box);
                    }}
                    onClick={(event) => {
                        if (event.detail === 0 && active && owner === undefined) {
                            selectedRef.current = box;
                            setSelected(box);
                        }
                    }}>
                    <span className="present-pop__gift-icon" aria-hidden="true">{owner ? '✓' : '🎁'}</span>
                    <span>{owner ? name(owner) : `Gift ${box + 1}`}</span>
                    {isSelected && <span className="present-pop__cursor" aria-hidden="true">YOU</span>}
                </button>;
            })}
        </div>
        {canGrab && <div className="present-pop__controls">
            <ArcadeJoystick label="Move between presents" onChange={(vector) => {
                joystick.current = vector;
                navigate(Date.now());
            }} />
            <button type="button" className="present-pop__pop" onPointerDown={(event) => { event.preventDefault(); popSelected(); }}
                onClick={(event) => { if (event.detail === 0) popSelected(); }}>
                POP SELECTED · SPACE / ENTER
            </button>
        </div>}
        <NavigationInput active={canGrab} onNavigate={navigate} onPop={popSelected} />
    </section>;
}

const keyboardDirections = { current: new Set<string>() };
function NavigationInput({ active, onNavigate, onPop }: { active: boolean; onNavigate: (timestamp: number) => void; onPop: () => void }): null {
    useEffect(() => {
        if (!active) {
            keyboardDirections.current.clear();
            return;
        }
        const handleKeyDown = (event: KeyboardEvent): void => {
            const key = event.key.toLowerCase();
            if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', 'w', 'a', 's', 'd'].includes(key)) {
                event.preventDefault();
                keyboardDirections.current.add(key);
                onNavigate(Date.now());
            } else if ((key === ' ' || key === 'enter') && !event.repeat) {
                event.preventDefault();
                onPop();
            }
        };
        const handleKeyUp = (event: KeyboardEvent): void => { keyboardDirections.current.delete(event.key.toLowerCase()); };
        const clear = (): void => { keyboardDirections.current.clear(); };
        window.addEventListener('keydown', handleKeyDown);
        window.addEventListener('keyup', handleKeyUp);
        window.addEventListener('blur', clear);
        const repeat = window.setInterval(() => { onNavigate(Date.now()); }, 60);
        return () => {
            window.removeEventListener('keydown', handleKeyDown);
            window.removeEventListener('keyup', handleKeyUp);
            window.removeEventListener('blur', clear);
            window.clearInterval(repeat);
            keyboardDirections.current.clear();
        };
    }, [active, onNavigate, onPop]);
    return null;
}

function explode(round: Round, now: number): Round {
    const data = state(round), available = [...data.available], picks = { ...data.picks };
    for (const id of data.safe) {
        if (picks[id] !== undefined) continue;
        const index = Math.floor(Math.random() * available.length);
        picks[id] = available.splice(index, 1)[0]!;
    }
    // Choose only after grabs close, so no client can discover a dangerous gift early.
    const victims = shufflePlayers(data.safe).slice(0, Math.max(1, Math.floor(data.safe.length / 3)));
    const bursts = victims.map((player, i) => ({ player, box: picks[player]!, phrase: phrases[(data.turn + i) % phrases.length]! }));
    return { ...round, data: {
        ...data, picks, available: [], phase: 'exploding', deadline: now + EXPLOSION_MS, bursts,
        safe: data.safe.filter((id) => !victims.includes(id)),
        eliminated: { ...data.eliminated, ...Object.fromEntries(victims.map((id) => [id, data.turn])) }
    } satisfies PopState };
}

export const presentPop: GamePlugin = {
    instructions: 'Use the joystick or arrow keys/WASD to move between presents. Press POP, Space, or Enter to choose one. Some presents explode; be the last player standing.',
    id: 'present-pop',
    name: 'Present Pop',
    previewPlayerCount: 4,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Present Pop needs 2 to 12 different players.');
        const order = shufflePlayers(ids);
        return { id: crypto.randomUUID(), gameId: 'present-pop', data: {
            order, safe: [...order], turn: 0, phase: 'grabbing', available: boxesFor(ids.length),
            picks: {}, deadline: Date.now() + GRAB_MS, bursts: [], eliminated: {}
        } satisfies PopState };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round), now = Date.now();
        if (data.phase !== 'grabbing' || now >= data.deadline || !data.safe.includes(playerId)
            || typeof action !== 'object' || action === null || !('turn' in action) || action.turn !== data.turn) return null;
        if (data.picks[playerId] !== undefined || !('box' in action) || typeof action.box !== 'number' || !Number.isInteger(action.box)
            || !data.available.includes(action.box)) return null;
        const next = { ...round, data: { ...data, picks: { ...data.picks, [playerId]: action.box }, available: data.available.filter((box) => box !== action.box) } };
        return { round: Object.keys(next.data.picks).length === data.safe.length ? explode(next, now) : next, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.phase === 'finished' || now < data.deadline) return null;
        if (data.phase === 'grabbing') return { round: explode(round, now) };
        if (data.safe.length === 1) {
            const placements = rankCompetitors(data.order.map((id) => ({ players: [id], value: data.eliminated[id] ?? data.turn + 1 })));
            return { round: { ...round, data: { ...data, phase: 'finished' } }, awards: { [data.safe[0]!]: 5 }, placements };
        }
        return { round: { ...round, data: {
            ...data, turn: data.turn + 1, phase: 'grabbing', available: boxesFor(data.safe.length),
            picks: {}, bursts: [], deadline: now + GRAB_MS
        } satisfies PopState } };
    },
    previewBotAction: (round, id) => {
        const data = state(round);
        if (data.phase !== 'grabbing' || !data.safe.includes(id) || Date.now() >= data.deadline || data.picks[id] !== undefined) return null;
        const box = data.available[0];
        return box === undefined ? null : { turn: data.turn, box };
    },
    PlayerView: PopView
};
