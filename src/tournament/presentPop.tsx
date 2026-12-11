import { useEffect, useRef, useState } from 'react';
import { shufflePlayers } from './partyArt';
import PartyArena, { type ArenaPoint } from './PartyArena';
import { VirtualJoystick } from './VirtualJoystick';
import { PresentPopStick } from './presentPopControls';
import { rankCompetitors } from './scoring';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/flash-games.css';
import '../styles/present-pop.css';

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
    positions: Record<string, ArenaPoint>;
    cursors: Record<string, number>;
    previewBotsPending?: boolean;
}

const GRAB_MS = 10_000;
const EXPLOSION_MS = 3_000;
const PREVIEW_BROWSE_MS = 6_000;
const colors = ['#d83c4c', '#28765a', '#f4c944', '#7dbbd5'];
const phrases = ['Merry Christmas!', 'Have a blast this Christmas!', 'Sleigh you later!', 'Ho ho BOOM!'];
const state = (round: Round): PopState => round.data as PopState;
const boxesFor = (count: number): number[] => Array.from({ length: count }, (_, i) => i);

export function presentPosition(box: number, count = 12): ArenaPoint & { y: number } {
    const columns = Math.min(4, count), rows = Math.ceil(count / columns);
    return { x: (box % columns - (columns - 1) / 2) * 2.5, z: (Math.floor(box / columns) - (rows - 1) / 2) * 3.2 - .8, y: 0 };
}

const boxPosition = (data: PopState, box: number): ArenaPoint & { y: number } => presentPosition(box, data.available.length + Object.keys(data.picks).length);
const characterPosition = (box: number, count: number): ArenaPoint => {
    const point = presentPosition(box, count);
    return { x: point.x - .9, z: point.z + .3 };
};
const spawnPositions = (ids: string[]): Record<string, ArenaPoint> => Object.fromEntries(ids.map((id, i) => [id, characterPosition(i, ids.length)]));
const initialCursors = (ids: string[]): Record<string, number> => Object.fromEntries(ids.map((id, i) => [id, i]));

function focusPresent(data: PopState, id: string, box: number): PopState {
    return {
        ...data, cursors: { ...data.cursors, [id]: box },
        positions: { ...data.positions, [id]: characterPosition(box, data.available.length + Object.keys(data.picks).length) }
    };
}

function PopView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const stick = useRef(new PresentPopStick());
    const [clock, setClock] = useState(Date.now);
    useEffect(() => {
        const timer = window.setInterval(() => { setClock(Date.now()); }, 100);
        return () => { window.clearInterval(timer); };
    }, []);
    useEffect(() => { stick.current.reset(); }, [data.turn, data.phase, data.picks[playerId]]);
    if (!data.order.includes(playerId)) return <p>This contest is underway. You can play in the next game.</p>;
    const now = clock - hostClockOffset;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const active = data.phase === 'grabbing' && data.safe.includes(playerId) && now < data.deadline;
    const canGrab = active && data.picks[playerId] === undefined;
    const focused = data.cursors[playerId];
    const move = (direction: -1 | 1): void => { if (canGrab) send({ type: 'step', turn: data.turn, direction }); };
    const confirm = (): void => { if (canGrab) send({ type: 'grab', turn: data.turn, box: focused }); };
    const age = Math.max(0, (now - (data.deadline - EXPLOSION_MS)) / 1000);
    return <section className="flash-game present-pop" onKeyDown={(event) => {
        if (event.defaultPrevented || !canGrab || event.repeat) return;
        const key = event.key.toLowerCase();
        if (['arrowleft', 'a', 'arrowright', 'd'].includes(key)) {
            event.preventDefault(); move(key === 'arrowleft' || key === 'a' ? -1 : 1);
        } else if ((key === 'enter' || key === ' ') && !(event.target instanceof HTMLButtonElement)) {
            event.preventDefault(); confirm();
        }
    }}>
        <p>Move the joystick left or right to move your whole character to the next available present. Confirm separately with Grab selected present. Everyone chooses together! After 10 seconds, unclaimed gifts are assigned automatically, then some explode. Last survivor wins.</p>
        <p><strong>{data.safe.length} players left · Round {data.turn + 1} · {data.phase === 'grabbing' ? `${Math.max(0, Math.ceil((data.deadline - now) / 1000))} seconds to grab` : data.phase === 'finished' ? 'Game over' : 'Christmas confetti blast!'}</strong></p>
        <p role="status">{data.phase === 'finished' ? data.safe.includes(playerId) ? 'You win!' : `${name(data.safe[0]!)} wins!`
            : !data.safe.includes(playerId) ? 'You are out. Watch the others play!'
                : data.phase === 'exploding' ? 'Safe! Get ready for the next pile.'
                    : data.picks[playerId] !== undefined ? 'Present grabbed! Watch the others choose.'
                        : `Present ${(focused ?? 0) + 1} selected. Move to browse, then grab to confirm.`}</p>
        {data.phase === 'exploding' && <p role="status">{data.bursts.map((burst) => `${name(burst.player)}: ${burst.phrase}`).join(' ')}</p>}
        <PartyArena players={players} label="Present Pop arena: top-down 3D view. Move left or right between presents, then confirm your choice."
            size={6} playerId={playerId} topDown
            actors={data.order.map((id) => ({
                id, ...data.positions[id]!, label: name(id), color: data.safe.includes(id) ? '#d83c4c' : '#777777',
                ...(data.eliminated[id] !== undefined ? { ragdoll: data.eliminated[id] === data.turn ? age : 3 } : {})
            }))}
            bursts={data.phase === 'exploding' ? data.bursts.map((burst) => ({
                id: `${data.turn}-${burst.player}`, ...data.positions[burst.player]!, phrase: burst.phrase, age
            })) : []}
            props={[
                ...data.available.map((box) => ({ id: `box-${box}`, kind: 'gift' as const, ...boxPosition(data, box), color: colors[box % colors.length]!,
                    ...(canGrab && box === focused ? { scale: 1.2 } : {}) })),
                ...Object.entries(data.picks).filter(([id]) => data.phase === 'grabbing' || !data.bursts.some((burst) => burst.player === id)).map(([id, box]) => ({
                    id: `held-${id}`, kind: 'gift' as const,
                    x: data.positions[id]!.x + .65, z: data.positions[id]!.z + .3,
                    y: .65, width: .45, height: .45, depth: .45, color: colors[box % colors.length]!
                }))
            ]}
            onSelect={canGrab ? (id) => {
                const match = /^box-(\d+)$/.exec(id);
                if (match) send({ type: 'focus', turn: data.turn, box: Number(match[1]) });
            } : undefined} />
        <div className="present-pop-controls">
            <VirtualJoystick label="Present selection joystick" disabled={!canGrab} onChange={({ x }) => {
                if (!canGrab) { stick.current.reset(); return; }
                const direction = stick.current.sample(x);
                if (direction) move(direction);
            }} />
            <div className="present-pop-actions" role="group" aria-label="Present selection">
                <button type="button" disabled={!canGrab} onClick={() => { move(-1); }}>Previous present</button>
                <button type="button" disabled={!canGrab} onClick={() => { move(1); }}>Next present</button>
                <button type="button" disabled={!canGrab} onClick={confirm}>Grab selected present</button>
            </div>
        </div>
        <p className="hint">Tilt once per present; center the joystick to move again. Use Left/Right or A/D, then Enter/Space to grab. Tapping a gift only moves to it.</p>
    </section>;
}

function explode(round: Round, now: number): Round {
    const data = state(round), available = [...data.available], picks = { ...data.picks }, positions = { ...data.positions };
    const count = available.length + Object.keys(picks).length;
    for (const id of data.safe) {
        if (picks[id] !== undefined) continue;
        const index = Math.floor(Math.random() * available.length);
        picks[id] = available.splice(index, 1)[0]!;
        positions[id] = characterPosition(picks[id], count);
    }
    // Choose only after grabs close, so no client can discover a dangerous gift early.
    const victims = shufflePlayers(data.safe).slice(0, Math.max(1, Math.floor(data.safe.length / 3)));
    const bursts = victims.map((player, i) => ({ player, box: picks[player]!, phrase: phrases[(data.turn + i) % phrases.length]! }));
    return { ...round, data: {
        ...data, picks, positions, available: [], phase: 'exploding', deadline: now + EXPLOSION_MS, bursts,
        safe: data.safe.filter((id) => !victims.includes(id)),
        eliminated: { ...data.eliminated, ...Object.fromEntries(victims.map((id) => [id, data.turn])) }
    } satisfies PopState };
}

export const presentPop: GamePlugin = {
    instructions: 'Move left or right to browse presents, then grab the selected present to confirm. Unclaimed gifts are assigned after ten seconds. Some explode; last survivor wins.',
    id: 'present-pop',
    name: 'Present Pop',
    previewPlayerCount: 4,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Present Pop needs 2 to 12 different players.');
        const order = shufflePlayers(ids);
        return { id: crypto.randomUUID(), gameId: 'present-pop', data: {
            order, safe: [...order], turn: 0, phase: 'grabbing', available: boxesFor(ids.length),
            picks: {}, deadline: Date.now() + GRAB_MS, bursts: [], eliminated: {}, positions: spawnPositions(order), cursors: initialCursors(order)
        } satisfies PopState };
    },
    createPreviewRound: (ids) => {
        const round = presentPop.createRound(ids);
        return { ...round, data: { ...state(round), previewBotsPending: true } satisfies PopState };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round), now = Date.now();
        if (data.phase !== 'grabbing' || now >= data.deadline || !data.safe.includes(playerId)
            || typeof action !== 'object' || action === null || !('turn' in action) || action.turn !== data.turn) return null;
        if (data.picks[playerId] !== undefined || !('type' in action)) return null;
        if (action.type === 'step') {
            if (!('direction' in action) || (action.direction !== -1 && action.direction !== 1)) return null;
            const index = data.available.indexOf(data.cursors[playerId]!);
            const box = data.available[index + action.direction];
            if (box === undefined) return null;
            return { round: { ...round, data: focusPresent(data, playerId, box) }, points: 0 };
        }
        if ((action.type !== 'grab' && action.type !== 'focus') || !('box' in action) || typeof action.box !== 'number'
            || !Number.isInteger(action.box) || !data.available.includes(action.box)) return null;
        if (action.type === 'focus') return { round: { ...round, data: focusPresent(data, playerId, action.box) }, points: 0 };
        if (action.box !== data.cursors[playerId]) return null;
        const grabbedBox = action.box;
        let nextData: PopState = { ...data, picks: { ...data.picks, [playerId]: grabbedBox }, available: data.available.filter((box) => box !== grabbedBox) };
        // A shared highlight is not a reservation. Move anyone displaced by a grab
        // to the next free gift without confirming on their behalf.
        for (const id of data.safe) {
            if (nextData.picks[id] !== undefined || nextData.cursors[id] !== grabbedBox || !nextData.available.length) continue;
            nextData = focusPresent(nextData, id, nextData.available.find((box) => box > grabbedBox) ?? nextData.available.at(-1)!);
        }
        const next = { ...round, data: nextData };
        return { round: Object.keys(next.data.picks).length === data.safe.length ? explode(next, now) : next, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        // The local preview driver advances bots only after an action or a changed
        // tick. Wake it once after browsing, without broadcasting idle hosted ticks.
        if (data.phase === 'grabbing' && data.previewBotsPending && now < data.deadline
            && now >= data.deadline - GRAB_MS + PREVIEW_BROWSE_MS) {
            return { round: { ...round, data: { ...data, previewBotsPending: false } satisfies PopState } };
        }
        if (data.phase === 'finished' || now < data.deadline) return null;
        if (data.phase === 'grabbing') return { round: explode(round, now) };
        if (data.safe.length === 1) {
            const placements = rankCompetitors(data.order.map((id) => ({ players: [id], value: data.eliminated[id] ?? data.turn + 1 })));
            return { round: { ...round, data: { ...data, phase: 'finished' } }, awards: { [data.safe[0]!]: 5 }, placements };
        }
        return { round: { ...round, data: {
            ...data, turn: data.turn + 1, phase: 'grabbing', available: boxesFor(data.safe.length),
            picks: {}, bursts: [], deadline: now + GRAB_MS, positions: { ...data.positions, ...spawnPositions(data.safe) }, cursors: initialCursors(data.safe),
            ...(data.previewBotsPending !== undefined ? { previewBotsPending: true } : {})
        } satisfies PopState } };
    },
    previewBotAction: (round, id) => {
        const data = state(round);
        const now = Date.now();
        if (data.phase !== 'grabbing' || !data.safe.includes(id) || now >= data.deadline || data.picks[id] !== undefined
            || now < data.deadline - GRAB_MS + PREVIEW_BROWSE_MS) return null;
        return { type: 'grab', turn: data.turn, box: data.cursors[id] };
    },
    PlayerView: PopView
};
