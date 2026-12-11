import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createSledPlayback, createSledRound, SLED_GIFTS, SLED_RAMPS, sledState, tickSled, type SledState } from './sledSimulation';
import { createSledScene } from './sledScene';
import { listenForSledKeys, SledControls, sledJoystick } from './sledControls';
import { VirtualJoystick } from './VirtualJoystick';
import type { GamePlugin, PlayerGameProps } from './types';
import '../styles/solstice-sled.css';

export { sledState } from './sledSimulation';

function SledView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = sledState(round), me = data.racers[playerId];
    const latest = useRef({ data, send, hostClockOffset });
    useLayoutEffect(() => { latest.current = { data, send, hostClockOffset }; }, [data, send, hostClockOffset]);
    const controls = useRef(new SledControls());
    const playback = useRef<ReturnType<typeof createSledPlayback> | null>(null);
    const transmit = useRef<((immediate?: boolean) => void) | null>(null);
    const sequence = useRef(me ? data.inputs[playerId]!.sequence : 0);
    const mount = useRef<HTMLDivElement>(null);
    const scene = useRef<ReturnType<typeof createSledScene> | null>(null);
    const [error, setError] = useState('');
    const [now, setNow] = useState(() => Date.now());
    useEffect(() => {
        const element = mount.current;
        if (!element) return;
        let cancelled = false, frame = 0, lastFrame = 0;
        const controller = createSledPlayback(latest.current.data, playerId);
        playback.current = controller;
        const render = (time: number): void => {
            const current = latest.current;
            controller.snapshot(current.data);
            const elapsed = lastFrame ? time - lastFrame : 0;
            lastFrame = time;
            const state = controller.frame(elapsed, Date.now() - current.hostClockOffset);
            scene.current?.update(state, true);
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
        const steering = controls.current;
        let lastSent = -Infinity;
        const publish = (immediate = true): void => {
            const current = latest.current, input = current.data.inputs[playerId];
            if (!input || current.data.finished || Date.now() - current.hostClockOffset >= current.data.endsAt) return;
            const intent = steering.sample();
            playback.current?.setInput(intent.x, intent.z, Date.now() - current.hostClockOffset);
            if (!immediate && performance.now() - lastSent < 50) return;
            lastSent = performance.now();
            sequence.current = Math.max(sequence.current, input.sequence) + 1;
            current.send({ sequence: sequence.current, ...intent });
        };
        transmit.current = publish;
        const stopKeys = me ? listenForSledKeys(steering, publish) : undefined;
        const timer = window.setInterval(() => {
            setNow(Date.now());
            publish();
        }, 150);
        return () => {
            clearInterval(timer); stopKeys?.(); transmit.current = null;
        };
    }, [round.id, playerId, Boolean(me)]);
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? `Sled ${data.order.indexOf(id) + 1}`;
    const standings = [...data.order].sort((a, b) => data.racers[b]!.score - data.racers[a]!.score);
    const countdown = Math.max(0, Math.ceil((data.startsAt - (now - hostClockOffset)) / 1000));
    return <section className="solstice-sled">
        <h3>Solstice Sled</h3>
        <p>Slide downhill automatically. Push the joystick forward (or hold ↑ / W) to speed up; pull back (↓ / S) to slow down. Steer left/right with the stick, arrows or A/D. Ride over gold ramps for floating presents; avoid trees and blue ice. Collect the most presents before anyone reaches the finish!</p>
        <p><strong>{data.finished ? 'Round complete' : countdown ? 'Get ready!' : `${Math.max(0, Math.ceil((data.endsAt - (now - hostClockOffset)) / 1000))} seconds left`}</strong>
            {me && <> · Your presents: {me.score}{me.spin > 0 ? ' · Spinning out!' : ''}</>}</p>
        <div className="sled-course">
            <div ref={mount} className="sled-scene" role="img" aria-label="3D snowy sledding slope with ramps, trees, ice, presents and a finish line" />
            {!data.finished && countdown > 0 && <div className="sled-countdown" aria-label={`Starting in ${countdown} seconds`}>{countdown}</div>}
        </div>
        {error && <p role="alert">{error}</p>}
        {!me && <p>This round is underway. Join the next game to play.</p>}
        <div className="sled-controls" aria-label="Sled steering controls">
            <VirtualJoystick label="Sled joystick: forward to accelerate, back to slow down" disabled={!me || data.finished}
                onChange={({ x, y }) => {
                    controls.current.set('joystick', sledJoystick(x, y));
                    transmit.current?.(x === 0 && y === 0);
                }} />
        </div>
        <h4>Present standings</h4>
        <ol className="sled-standings">{standings.map((id) => <li key={id}>#{data.order.indexOf(id) + 1} {name(id)}{id === playerId ? ' (you)' : ''}: {data.racers[id]!.score}</li>)}</ol>
    </section>;
}

export const solsticeSled: GamePlugin = {
    instructions: 'Slide downhill automatically after the countdown. Push forward or hold Up/W to speed up; pull back or hold Down/S to slow down. Steer, collect presents, and reach the finish.',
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
        const available = SLED_GIFTS.map((gift, i) => ({ ...gift, i })).filter((gift) => !data.collected.includes(gift.i) && gift.z >= racer.z - .5);
        const target = available.sort((a, b) =>
            Math.hypot(a.x - racer.x, a.z - racer.z) + (a.y > 1 ? 4 : 0)
            - Math.hypot(b.x - racer.x, b.z - racer.z) - (b.y > 1 ? 4 : 0))[0];
        const ramp = target && target.y > 1 && racer.y === 0
            ? SLED_RAMPS.find((item) => item.x === target.x && Math.abs(item.z - target.z - 3) < .01) : undefined;
        const waypoint = ramp && racer.z <= ramp.z ? { x: ramp.x, z: ramp.z + 1 } : target;
        const dx = waypoint ? waypoint.x - racer.x : 0, dz = waypoint ? waypoint.z - racer.z : 1;
        const x = Math.max(-1, Math.min(1, dx / 2));
        const z = Math.abs(dx) > Math.max(1, dz) ? 0 : 1;
        const length = Math.max(1, Math.hypot(x, z));
        return { sequence: input.sequence + 1, x: x / length, z: z / length };
    },
    PlayerView: SledView
};
