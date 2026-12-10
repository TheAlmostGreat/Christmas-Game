import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createSledPlayback, createSledRound, SLED_GIFTS, SLED_RAMPS, sledState, sledSteering, tickSled, type SledState } from './sledSimulation';
import { ArcadeJoystick, useArcadeJoystick } from './ArcadeJoystick';
import { createSledScene } from './sledScene';
import type { GamePlugin, PlayerGameProps } from './types';
import '../styles/solstice-sled.css';

export { sledState } from './sledSimulation';

type Direction = 'left' | 'right' | 'up' | 'down';
const directions: Direction[] = ['up', 'left', 'down', 'right'];
const keyDirections: Record<string, Direction> = {
    arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right',
    arrowup: 'up', w: 'up', arrowdown: 'down', s: 'down'
};

function SledView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = sledState(round), me = data.racers[playerId];
    const latest = useRef({ data, send, hostClockOffset });
    useLayoutEffect(() => { latest.current = { data, send, hostClockOffset }; }, [data, send, hostClockOffset]);
    const heldKeys = useRef(new Set<string>());
    const heldButtons = useRef(new Set<Direction>());
    const joystick = useArcadeJoystick();
    const steering = useRef({ x: 0, z: 0 });
    const sequence = useRef(data.inputs[playerId]?.sequence ?? 0);
    const playback = useRef<ReturnType<typeof createSledPlayback> | null>(null);
    const mount = useRef<HTMLDivElement>(null);
    const scene = useRef<ReturnType<typeof createSledScene> | null>(null);
    const [error, setError] = useState('');
    const [now, setNow] = useState(() => Date.now());
    const sendInput = (): void => {
        const current = latest.current, input = current.data.inputs[playerId];
        if (!input || current.data.finished || Date.now() - current.hostClockOffset >= current.data.endsAt) return;
        sequence.current = Math.max(sequence.current, input.sequence) + 1;
        current.send({ sequence: sequence.current, ...steering.current });
    };
    const updateInput = (): void => {
        const pressed = (direction: Direction): boolean => heldButtons.current.has(direction)
            || [...heldKeys.current].some((key) => keyDirections[key] === direction);
        const x = Number(pressed('right')) - Number(pressed('left')) + joystick.vector.current.x;
        const y = Number(pressed('down')) - Number(pressed('up')) + joystick.vector.current.y;
        const next = sledSteering(x, y);
        if (next.x === steering.current.x && next.z === steering.current.z) return;
        steering.current = next;
        playback.current?.setInput(next.x, next.z, Date.now() - latest.current.hostClockOffset);
        sendInput();
    };
    const updateInputRef = useRef(updateInput);
    const sendInputRef = useRef(sendInput);
    useLayoutEffect(() => { updateInputRef.current = updateInput; sendInputRef.current = sendInput; });
    useEffect(() => {
        const element = mount.current;
        if (!element) return;
        let cancelled = false, frame = 0, lastFrame = 0;
        const initial = latest.current;
        const controller = createSledPlayback(initial.data, playerId);
        playback.current = controller;
        controller.setInput(steering.current.x, steering.current.z, initial.data.time);
        const render = (time: number): void => {
            const current = latest.current;
            controller.snapshot(current.data);
            const elapsed = lastFrame ? time - lastFrame : 0;
            lastFrame = time;
            const state = controller.frame(elapsed, Date.now() - current.hostClockOffset);
            scene.current?.update(state, elapsed);
            frame = requestAnimationFrame(render);
        };
        frame = requestAnimationFrame(render);
        void import('three').then((THREE) => {
            if (cancelled) return;
            scene.current = createSledScene(THREE, element, playerId);
        }).catch(() => { if (!cancelled) setError('3D graphics could not start.'); });
        return () => {
            cancelled = true; cancelAnimationFrame(frame); playback.current = null;
            scene.current?.dispose(); scene.current = null;
        };
    }, [round.id, playerId]);
    useEffect(() => {
        const keys = heldKeys.current, buttons = heldButtons.current;
        const reset = (): void => { keys.clear(); buttons.clear(); joystick.onChange({ x: 0, y: 0 }); updateInputRef.current(); };
        const handle = (event: KeyboardEvent, down: boolean): void => {
            const key = event.key.toLowerCase(), direction = keyDirections[key];
            if (!direction || !me || (event.target instanceof HTMLElement && /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName))) return;
            event.preventDefault();
            if (down) keys.add(key); else keys.delete(key);
            updateInputRef.current();
        };
        const down = (event: KeyboardEvent): void => { handle(event, true); };
        const up = (event: KeyboardEvent): void => { handle(event, false); };
        window.addEventListener('keydown', down); window.addEventListener('keyup', up);
        window.addEventListener('blur', reset); document.addEventListener('visibilitychange', reset);
        const timer = window.setInterval(() => { setNow(Date.now()); sendInputRef.current(); }, 200);
        return () => {
            clearInterval(timer); reset();
            window.removeEventListener('keydown', down); window.removeEventListener('keyup', up);
            window.removeEventListener('blur', reset); document.removeEventListener('visibilitychange', reset);
        };
    }, [round.id, playerId, Boolean(me), joystick.onChange]);
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? `Sled ${data.order.indexOf(id) + 1}`;
    const standings = [...data.order].sort((a, b) => data.racers[b]!.score - data.racers[a]!.score);
    return <section className="solstice-sled">
        <h3>Solstice Sled</h3>
        <p>Steer in all directions with the joystick, arrows, WASD, or the steering buttons. The slope carries you downhill; hold up to climb. Ride over gold ramps downhill to jump for floating presents. Trees and blue ice spin you out temporarily. Collect the most presents before time runs out!</p>
        <p><strong>{data.finished ? 'Round complete' : `${Math.max(0, Math.ceil((data.endsAt - (now - hostClockOffset)) / 1000))} seconds left`}</strong>
            {me && <> · Your presents: {me.score}{me.spin > 0 ? ' · Spinning out!' : ''}</>}</p>
        <div ref={mount} className="sled-scene" role="img" aria-label="3D snowy sledding slope with ramps, trees, ice and presents" />
        {error && <p role="alert">{error}</p>}
        {!me && <p>This round is underway. Join the next game to play.</p>}
        {me && !data.finished && <ArcadeJoystick label="Sled steering joystick" onChange={(vector) => {
            joystick.onChange(vector); updateInput();
        }} />}
        <div className="sled-controls" aria-label="Sled steering controls">
            {directions.map((direction) => <button key={direction} type="button" disabled={!me || data.finished}
                aria-label={`Steer ${direction}`} className={`sled-control-${direction}`}
                onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); heldButtons.current.add(direction); updateInput(); }}
                onPointerUp={() => { heldButtons.current.delete(direction); updateInput(); }}
                onPointerCancel={() => { heldButtons.current.delete(direction); updateInput(); }}
                onLostPointerCapture={() => { heldButtons.current.delete(direction); updateInput(); }}
                onKeyDown={(event) => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); heldButtons.current.add(direction); updateInput(); } }}
                onKeyUp={(event) => { if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); heldButtons.current.delete(direction); updateInput(); } }}
                onBlur={() => { heldButtons.current.delete(direction); updateInput(); }}>{direction}</button>)}
        </div>
        <h4>Present standings</h4>
        <ol className="sled-standings">{standings.map((id) => <li key={id}>#{data.order.indexOf(id) + 1} {name(id)}{id === playerId ? ' (you)' : ''}: {data.racers[id]!.score}</li>)}</ol>
    </section>;
}

export const solsticeSled: GamePlugin = {
    instructions: 'Steer with the joystick, arrows, WASD, or steering buttons. Ride downhill over ramps to collect presents; avoid trees and blue ice.',
    id: 'solstice-sled', name: 'Solstice Sled', previewPlayerCount: 6,
    createRound: createSledRound, createPreviewRound: createSledRound, addPlayer: (round) => round,
    play: (round, id, action) => {
        const data = sledState(round), previous = Object.hasOwn(data.inputs, id) ? data.inputs[id] : undefined;
        if (!previous || data.finished || Date.now() >= data.endsAt || typeof action !== 'object' || action === null
            || !('sequence' in action) || typeof action.sequence !== 'number' || !Number.isSafeInteger(action.sequence) || action.sequence <= previous.sequence
            || !('x' in action) || typeof action.x !== 'number' || !Number.isFinite(action.x)
            || !('z' in action) || typeof action.z !== 'number' || !Number.isFinite(action.z) || Math.hypot(action.x, action.z) > 1.001) return null;
        return { round: { ...round, data: { ...data, inputs: { ...data.inputs, [id]: {
            sequence: action.sequence, x: action.x, z: action.z, updatedAt: data.time
        } } } }, points: 0 };
    },
    tick: tickSled,
    previewBotAction: (round, id) => {
        const data: SledState = sledState(round), racer = data.racers[id], input = data.inputs[id];
        if (data.finished || !racer || !input || input.updatedAt === data.time) return null;
        const available = SLED_GIFTS.map((gift, i) => ({ ...gift, i })).filter((gift) => !data.collected.includes(gift.i));
        const target = available.sort((a, b) =>
            Math.hypot(a.x - racer.x, a.z - racer.z) + (a.y > 1 ? 4 : 0)
            - Math.hypot(b.x - racer.x, b.z - racer.z) - (b.y > 1 ? 4 : 0))[0];
        const ramp = target && target.y > 1 && racer.y === 0
            ? SLED_RAMPS.find((item) => item.x === target.x && Math.abs(item.z - target.z - 3) < .01) : undefined;
        const waypoint = ramp ? { x: ramp.x, z: racer.z > ramp.z ? ramp.z - 2 : ramp.z + 1 } : target;
        const dx = waypoint ? waypoint.x - racer.x : 0, dz = waypoint ? waypoint.z - racer.z : 1;
        const length = Math.hypot(dx, dz) || 1;
        return { sequence: input.sequence + 1, x: dx / length, z: dz / length };
    },
    PlayerView: SledView
};
