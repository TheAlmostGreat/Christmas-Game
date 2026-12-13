import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { PartyArena, type ArenaPoint } from './PartyArena';
import { VirtualJoystick } from './VirtualJoystick';
import { shufflePlayers } from './partyArt';
import {
    advanceRush, finishRush, moveRush, rushDifficulty, rushPenguins,
    RUSH_DURATION, RUSH_EDGE, RUSH_SPEED, type RushState
} from './penguinRushSimulation';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/penguin-parade.css';

const state = (round: Round): RushState => round.data as RushState;

function ParadeView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = state(round), me = data.racers[playerId];
    const [now, setNow] = useState(() => Date.now());
    const latest = useRef({ data, playerId, send, hostClockOffset });
    const intent = useRef<{ target: ArenaPoint } | { direction: ArenaPoint } | null>(null);
    useLayoutEffect(() => { latest.current = { data, playerId, send, hostClockOffset }; }, [data, playerId, send, hostClockOffset]);
    useEffect(() => {
        const clear = (): void => {
            if (intent.current && 'direction' in intent.current) latest.current.send({ direction: { x: 0, z: 0 } });
            intent.current = null;
        };
        const timer = window.setInterval(() => {
            const time = Date.now(), current = latest.current, racer = current.data.racers[current.playerId];
            setNow(time);
            if (racer?.eliminatedAt !== null || current.data.finished || time - current.hostClockOffset >= current.data.deadline) {
                clear(); return;
            }
            if (intent.current && 'target' in intent.current
                && Math.hypot(intent.current.target.x - racer.x, intent.current.target.z - racer.z) < .01) clear();
            if (intent.current && !document.hidden) current.send(intent.current);
        }, 100);
        window.addEventListener('blur', clear);
        document.addEventListener('visibilitychange', clear);
        return () => {
            clearInterval(timer); clear();
            window.removeEventListener('blur', clear);
            document.removeEventListener('visibilitychange', clear);
        };
    }, [round.id, playerId]);
    if (!me) return <p>This contest is underway. You can play in the next game.</p>;
    const hostNow = Math.min(now - hostClockOffset, data.deadline);
    const active = !data.finished && hostNow < data.deadline && me.eliminatedAt === null;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const standings = [...data.order].sort((a, b) => (data.racers[b]!.eliminatedAt ?? data.deadline) - (data.racers[a]!.eliminatedAt ?? data.deadline));
    const move = (point: ArenaPoint): void => {
        if (!active || Date.now() - hostClockOffset >= data.deadline) return;
        const next = { target: { x: Math.max(-RUSH_EDGE, Math.min(RUSH_EDGE, point.x)), z: Math.max(-RUSH_EDGE, Math.min(RUSH_EDGE, point.z)) } };
        const start = !intent.current || 'direction' in intent.current;
        intent.current = next;
        if (start) send(next);
    };
    return <section className="parade-game">
        <p>Survive the penguin rush for 60 seconds or be the last player standing! Penguins charge from the left and push you towards the water. The rush gets harder every five seconds. Tap or drag the arena to move, use the arrow keys, or steer with the joystick.</p>
        <p><strong>{Math.max(0, Math.ceil((data.deadline - hostNow) / 1000))}s · Rush level {rushDifficulty(hostNow - data.startsAt) + 1} · {me.hits} bumps</strong></p>
        <PartyArena players={players} label="Penguin Parade survival arena" playerId={playerId} size={6} openIce
            onMove={active ? move : undefined}
            actors={data.order.map((id, i) => ({
                id, x: data.racers[id]!.x, z: data.racers[id]!.z,
                ...(data.racers[id]!.eliminatedAt !== null ? { y: -.7 } : {}),
                label: name(id), color: ['#ef5b73', '#49b8ed', '#ffc857', '#9b79ec'][i % 4]!
            }))}
            penguinWave={{ penguins: rushPenguins(data), hostClockOffset, stopAt: data.finished ? data.simulatedAt : data.deadline }} />
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'You tie for first!' : `${data.winners.map(name).join(', ')} wins.`}</p>
            : me.eliminatedAt !== null ? <p role="status">You were pushed into the water. Watch the remaining players!</p>
                : <VirtualJoystick label="Penguin movement" disabled={!active} onChange={(value) => {
                if (!value.x && !value.y) {
                    if (intent.current && 'direction' in intent.current) {
                        intent.current = null;
                        send({ direction: { x: 0, z: 0 } });
                    }
                    return;
                }
                    const next = { direction: { x: value.x, z: value.y } };
                const start = !intent.current || 'target' in intent.current;
                    intent.current = next;
                if (start && active && Date.now() - hostClockOffset < data.deadline) send(next);
                }} />}
        <h4>Standings</h4>
        <ol>{standings.map((id) => {
            const eliminatedAt = data.racers[id]!.eliminatedAt;
            return <li key={id}>{name(id)}{id === playerId ? ' (you)' : ''}: {eliminatedAt === null
                ? 'Surviving' : `Out at ${((eliminatedAt - data.startsAt) / 1000).toFixed(1)}s`}</li>;
        })}</ol>
        <p>Survivors tie for first; eliminated players rank by survival time.</p>
    </section>;
}

export const penguinParade: GamePlugin = {
    instructions: 'Dodge penguins coming from the left and survive for 60 seconds or be the last player standing.',
    id: 'penguin-parade', name: 'Penguin Parade', previewPlayerCount: 6,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Penguin Parade needs 2 to 12 different players.');
        const order = shufflePlayers(ids), now = Date.now();
        return { id: crypto.randomUUID(), gameId: 'penguin-parade', data: {
            order, racers: Object.fromEntries(order.map((id, i) => [id, {
                x: 2.5 + (i % 3) * 1.5, z: (Math.floor(i / 3) - 1.5) * 2.5,
                hits: 0, movedAt: now, eliminatedAt: null
            }])),
            startsAt: now, simulatedAt: now, deadline: now + RUSH_DURATION,
            waveSeed: Math.floor(Math.random() * 0x100000000), finished: false, winners: []
        } satisfies RushState };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const initial = state(round), now = Date.now();
        if (initial.finished || now >= initial.deadline || !Object.hasOwn(initial.racers, playerId)
            || typeof action !== 'object' || action === null) return null;
        const mode = 'direction' in action ? 'direction' : 'target' in action ? 'target' : 'move' in action ? 'move' : null;
        if (!mode) return null;
        const point: unknown = (action as Record<string, unknown>)[mode];
        if (!point || typeof point !== 'object' || !('x' in point) || !('z' in point) || typeof point.x !== 'number' || typeof point.z !== 'number'
            || !Number.isFinite(point.x) || !Number.isFinite(point.z)
            || (mode === 'direction' ? Math.hypot(point.x, point.z) > 1.001 : Math.abs(point.x) > RUSH_EDGE || Math.abs(point.z) > RUSH_EDGE)) return null;
        const data = advanceRush(initial, now), racer = data.racers[playerId]!;
        if (data.order.filter((id) => data.racers[id]!.eliminatedAt === null).length <= 1) {
            const result = finishRush(data);
            return { round: { ...round, data: result.data }, points: 0, awards: result.awards, placements: result.placements };
        }
        if (racer.hits !== initial.racers[playerId]!.hits) return { round: { ...round, data }, points: 0 };
        if (racer.eliminatedAt !== null) return null;
        if (mode === 'direction' && point.x === 0 && point.z === 0) return { round: { ...round, data }, points: 0 };
        const dx = mode === 'direction' ? point.x : point.x - racer.x;
        const dz = mode === 'direction' ? point.z : point.z - racer.z;
        const distance = Math.hypot(dx, dz), allowance = Math.min(1.2, Math.max(0, now - racer.movedAt) * RUSH_SPEED);
        if (distance < .01 || allowance < .01 || (mode === 'move' && distance > allowance)) return null;
        const step = mode === 'direction' ? allowance * Math.min(distance, 1) : Math.min(distance, allowance);
        const target = {
            x: Math.max(-RUSH_EDGE, Math.min(RUSH_EDGE, racer.x + dx / distance * step)),
            z: Math.max(-RUSH_EDGE, Math.min(RUSH_EDGE, racer.z + dz / distance * step))
        };
        if (Math.hypot(target.x - racer.x, target.z - racer.z) < .01) return null;
        const next = moveRush(data, playerId, target, now);
        if (next.order.filter((id) => next.racers[id]!.eliminatedAt === null).length <= 1) {
            const result = finishRush(next);
            return { round: { ...round, data: result.data }, points: 0, awards: result.awards, placements: result.placements };
        }
        return { round: { ...round, data: next }, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished || now <= data.simulatedAt) return null;
        const next = advanceRush(data, now);
        if (now >= data.deadline || next.order.filter((id) => next.racers[id]!.eliminatedAt === null).length <= 1) {
            const result = finishRush(next);
            return { round: { ...round, data: result.data }, awards: result.awards, placements: result.placements };
        }
        return { round: { ...round, data: next } };
    },
    previewBotAction: (round, id) => {
        const data = state(round), racer = data.racers[id], now = Date.now();
        if (data.finished || now >= data.deadline || racer?.eliminatedAt !== null || now - racer.movedAt < 250) return null;
        const step = Math.min(.8, (now - racer.movedAt) * RUSH_SPEED);
        const direction = id.charCodeAt(id.length - 1) % 2 ? 1 : -1;
        const targets = [
            { x: Math.max(-RUSH_EDGE + .1, racer.x - step), z: racer.z },
            { x: racer.x, z: Math.max(-RUSH_EDGE, Math.min(RUSH_EDGE, racer.z + direction * step)) },
            { x: racer.x, z: Math.max(-RUSH_EDGE, Math.min(RUSH_EDGE, racer.z - direction * step)) }
        ];
        const target = targets.find((point) => Math.hypot(point.x - racer.x, point.z - racer.z) >= .01
            && moveRush(data, id, point, now).racers[id]!.hits === racer.hits);
        return target ? { move: target } : null;
    },
    PlayerView: ParadeView
};
