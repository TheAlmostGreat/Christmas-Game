import { useEffect, useState } from 'react';
import { ArcadeJoystick } from './ArcadeJoystick';
import { useJoystickMotion } from './useJoystickMotion';
import { PartyArena, type ArenaPoint } from './PartyArena';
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
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 250);
        return () => { clearInterval(timer); };
    }, []);
    const joystick = useJoystickMotion(({ x, y }) => {
        if (!me || me.eliminatedAt !== null || data.finished || Date.now() - hostClockOffset >= data.deadline) return;
        const hostTime = Math.min(Date.now() - hostClockOffset, data.deadline);
        const distance = Math.min(1.1, Math.max(0, hostTime - me.movedAt - 25) * RUSH_SPEED);
        const target = { x: Math.max(-RUSH_EDGE, Math.min(RUSH_EDGE, me.x + x * distance)), z: Math.max(-RUSH_EDGE, Math.min(RUSH_EDGE, me.z + y * distance)) };
        if (Math.hypot(target.x - me.x, target.z - me.z) >= .01) send({ move: target });
    }, !!me && me.eliminatedAt === null && !data.finished && now - hostClockOffset < data.deadline);
    if (!me) return <p>This contest is underway. You can play in the next game.</p>;
    const hostNow = Math.min(now - hostClockOffset, data.deadline);
    const active = !data.finished && hostNow < data.deadline && me.eliminatedAt === null;
    const name = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    const standings = [...data.order].sort((a, b) => (data.racers[b]!.eliminatedAt ?? data.deadline) - (data.racers[a]!.eliminatedAt ?? data.deadline));
    const move = (point: ArenaPoint): void => {
        const moveTime = Date.now() - hostClockOffset;
        if (!active || moveTime >= data.deadline) return;
        const x = Math.max(-RUSH_EDGE, Math.min(RUSH_EDGE, point.x)), z = Math.max(-RUSH_EDGE, Math.min(RUSH_EDGE, point.z));
        const distance = Math.hypot(x - me.x, z - me.z);
        const step = Math.min(distance, 1.1, Math.max(0, moveTime - me.movedAt - 25) * RUSH_SPEED);
        if (step < .01) return;
        send({ move: { x: me.x + (x - me.x) * step / distance, z: me.z + (z - me.z) * step / distance } });
    };
    return <section className="parade-game">
        <p>Survive the penguin rush for 60 seconds! Dodge the waves and giant penguins: they push you towards the water. The rush gets harder every five seconds.</p>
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
                : <div className="parade-controls" aria-label="Movement controls"><ArcadeJoystick onChange={joystick} label="Crossing joystick" /></div>}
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
    instructions: 'Use the joystick or arena arrow keys to dodge the penguins and survive on the ice for 60 seconds.',
    id: 'penguin-parade', name: 'Penguin Parade', previewPlayerCount: 6,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) throw new Error('Penguin Parade needs 2 to 12 different players.');
        const order = shufflePlayers(ids), now = Date.now();
        return { id: crypto.randomUUID(), gameId: 'penguin-parade', data: {
            order, racers: Object.fromEntries(order.map((id, i) => [id, {
                x: (i % 4 - 1.5) * 1.4, z: (Math.floor(i / 4) - 1) * 1.5,
                hits: 0, movedAt: now, safeUntil: now, eliminatedAt: null, hitPenguins: []
            }])),
            startsAt: now, simulatedAt: now, deadline: now + RUSH_DURATION,
            waveSeed: Math.floor(Math.random() * 0x100000000), finished: false, winners: []
        } satisfies RushState };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const initial = state(round), now = Date.now();
        if (initial.finished || now >= initial.deadline || !Object.hasOwn(initial.racers, playerId)
            || typeof action !== 'object' || action === null || !('move' in action)) return null;
        const point = action.move;
        if (!point || typeof point !== 'object' || !('x' in point) || !('z' in point) || typeof point.x !== 'number' || typeof point.z !== 'number'
            || !Number.isFinite(point.x) || !Number.isFinite(point.z) || Math.abs(point.x) > RUSH_EDGE || Math.abs(point.z) > RUSH_EDGE) return null;
        const data = advanceRush(initial, now), racer = data.racers[playerId]!;
        if (data.order.every((id) => data.racers[id]!.eliminatedAt !== null)) {
            const result = finishRush(data);
            return { round: { ...round, data: result.data }, points: 0, awards: result.awards, placements: result.placements };
        }
        if (racer.hits !== initial.racers[playerId]!.hits) return { round: { ...round, data }, points: 0 };
        if (racer.eliminatedAt !== null) return null;
        const distance = Math.hypot(point.x - racer.x, point.z - racer.z);
        if (distance < .01 || distance > Math.min(1.2, Math.max(0, now - racer.movedAt) * RUSH_SPEED)) return null;
        const next = moveRush(data, playerId, { x: point.x, z: point.z }, now);
        if (next.order.every((id) => next.racers[id]!.eliminatedAt !== null)) {
            const result = finishRush(next);
            return { round: { ...round, data: result.data }, points: 0, awards: result.awards, placements: result.placements };
        }
        return { round: { ...round, data: next }, points: 0 };
    },
    tick: (round, now) => {
        const data = state(round);
        if (data.finished || now <= data.simulatedAt) return null;
        const next = advanceRush(data, now);
        if (now >= data.deadline || next.order.every((id) => next.racers[id]!.eliminatedAt !== null)) {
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
