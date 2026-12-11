import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { LobbyInterpolation } from './lobbyMovement';
import { LOBBY_STEP } from './lobbyPhysics';
import { rankCompetitors } from './scoring';
import { AvatarPortrait } from './AvatarPortrait';
import { characterSpriteRows } from './LobbyCharacter';
import { FighterControls, joystickInput } from './fighterControls';
import {
    createFighter, decodeFighterCommands, encodeFighterCommands, fighterState, FighterPrediction,
    FIGHTER_COUNTDOWN, FIGHTER_DURATION, FIGHTER_MAX_PENDING, FIGHTER_WIDTH, stepFight,
    fighterAttackTiming, type FighterInput, type FighterState
} from './fighterSimulation';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/festive-fighters.css';

function createRound(ids: string[], teams?: string[][]): Round {
    if (ids.length !== 2 || new Set(ids).size !== 2) throw new Error('Festive Fighters needs exactly two different players.');
    if (teams && (teams.length !== 2 || teams.some((team, index) => team.length !== 2 || team[0] !== ids[index])
        || new Set(teams.flat()).size !== 4)) throw new Error('A team tiebreak needs two different players per side.');
    const now = Date.now(), startsAt = now + FIGHTER_COUNTDOWN;
    const roster = teams?.flat() ?? ids;
    return { id: crypto.randomUUID(), gameId: 'festive-fighters', data: {
        order: [...ids], ...(teams ? { teams: teams.map((team) => [...team]) } : {}),
        fighters: Object.fromEntries(roster.map((id) => [id, createFighter(teams ? (teams[0]!.includes(id) ? 260 : 540) : (id === ids[0] ? 260 : 540),
            teams ? (teams[0]!.includes(id) ? 1 : -1) : (id === ids[0] ? 1 : -1))])),
        queues: Object.fromEntries(roster.map((id) => [id, []])), startsAt, endsAt: startsAt + FIGHTER_DURATION,
        time: now, finished: false, winners: []
    } satisfies FighterState };
}

function FightersView(props: PlayerGameProps): React.ReactNode {
    const { round, playerId, players = [] } = props;
    const data = fighterState(round);
    const [initialFighters] = useState(data.fighters);
    const latest = useRef(props);
    const controls = useRef(new FighterControls());
    const joystickPointer = useRef<number | null>(null);
    const joystickKnob = useRef<HTMLSpanElement>(null);
    const viewport = useRef<SVGSVGElement>(null);
    const figures = useRef(new Map<string, SVGGElement>());
    const poses = useRef(new Map<string, SVGGElement>());
    const sprites = useRef(new Map<string, SVGSVGElement>());
    const timer = useRef<HTMLOutputElement>(null);
    const status = useRef<HTMLParagraphElement>(null);
    const participating = data.order.includes(playerId);
    useLayoutEffect(() => { latest.current = props; }, [props]);
    useLayoutEffect(() => {
        const initial = fighterState(latest.current.round);
        const own = participating ? initial.fighters[playerId] : undefined;
        const prediction = own ? new FighterPrediction(own) : undefined;
        const interpolation = new LobbyInterpolation();
        const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
        let last = performance.now(), accumulator = 0, lastSent = -Infinity, lastButtons = '';
        let snapshot = -Infinity, animation = 0;
        const frame = (now: number): void => {
            const current = latest.current, state = fighterState(current.round);
            const dt = Math.min(.1, Math.max(0, (now - last) / 1000));
            last = now;
            const hostNow = Date.now() - (current.hostClockOffset ?? 0);
            const active = !state.finished && hostNow >= state.startsAt && hostNow < state.endsAt && !document.hidden;
            if (state.time > snapshot || snapshot === -Infinity) {
                interpolation.push(state.fighters, state.time, now);
                const body = state.fighters[playerId];
                if (body) prediction?.reconcile(body);
                snapshot = state.time;
            }
            if (prediction && active) {
                accumulator += dt;
                while (accumulator + 1e-9 >= LOBBY_STEP) {
                    prediction.step(controls.current.sample());
                    accumulator -= LOBBY_STEP;
                }
                const buttons = JSON.stringify(prediction.pending.at(-1)?.input);
                if (prediction.pending.length && (now - lastSent >= 100 || buttons !== lastButtons)) {
                    current.send(encodeFighterCommands(prediction.pending));
                    lastSent = now;
                }
                lastButtons = buttons;
            } else accumulator = 0;
            const positions = interpolation.sample(now);
            const displayed = state.order.map((id) => {
                const body = state.fighters[id]!;
                const position = id === playerId && prediction && !state.finished ? prediction.display(dt) : positions[id] ?? body;
                const pose = id === playerId && prediction && !state.finished ? prediction.body : body;
                const figure = figures.current.get(id), sprite = poses.current.get(id);
                figure?.setAttribute('transform', `translate(${position.x} ${300 - position.y})`);
                sprite?.setAttribute('transform', `scale(${pose.facing} 1)`);
                const className = `fighter-pose${pose.attack ? ` is-${pose.attack}` : ''}${pose.blocking ? ' is-blocking' : ''}${pose.stun ? ' is-hit' : ''}`;
                sprite?.setAttribute('class', className);
                const motionTime = reducedMotion.matches ? 0 : now;
                const frame = state.finished ? pose.health === 0 ? 15 : state.winners.includes(id) ? 16 + Math.floor(motionTime / 180) % 3 : 0
                    : pose.stun ? 11 + Math.floor(motionTime / 100) % 2
                        : pose.attack ? (pose.attack === 'jab' ? 5 : 8) + Math.min(2, Math.floor(
                            (fighterAttackTiming[pose.attack].duration - pose.attackTicks) * 3 / fighterAttackTiming[pose.attack].duration))
                                : position.grounded === false ? 4 : position.moving ? 1 + Math.floor(motionTime / 120) % 3 : 0;
                const side = state.order.indexOf(id);
                const avatarId = current.players?.find((player) => player.id === id)?.avatarId ?? (side ? 'chris' : 'harry');
                sprites.current.get(id)?.setAttribute('viewBox', `${frame * 200} ${characterSpriteRows[avatarId] * 120} 200 120`);
                return position;
            });
            const left = Math.min(...displayed.map((body) => body.x)), right = Math.max(...displayed.map((body) => body.x));
            const width = Math.min(FIGHTER_WIDTH, Math.max(400, right - left + 210));
            const center = Math.max(width / 2, Math.min(FIGHTER_WIDTH - width / 2, (left + right) / 2));
            viewport.current?.setAttribute('viewBox', `${center - width / 2} 0 ${width} 360`);
            const seconds = hostNow < state.startsAt ? String(Math.ceil((state.startsAt - hostNow) / 1000))
                : String(Math.max(0, Math.ceil((state.endsAt - hostNow) / 1000)));
            if (timer.current && timer.current.textContent !== seconds) timer.current.textContent = seconds;
            if (status.current) {
                const text = state.finished ? 'Round over' : prediction?.stalled ? 'Waiting for the host to catch up...'
                    : hostNow < state.startsAt ? 'Get ready!' : participating ? 'Fight!'
                        : state.teams?.some((team) => team.includes(playerId)) ? 'Waiting for your turn' : 'Watching the duel';
                if (status.current.textContent !== text) status.current.textContent = text;
            }
            animation = requestAnimationFrame(frame);
        };
        animation = requestAnimationFrame(frame);
        return () => { cancelAnimationFrame(animation); };
    }, [round.id, playerId, participating]);

    useEffect(() => {
        const keys: Record<string, keyof FighterInput> = {
            arrowleft: 'left', a: 'left', arrowright: 'right', d: 'right',
            arrowup: 'jump', w: 'jump', ' ': 'jump', j: 'jab', k: 'special', l: 'block', arrowdown: 'block', s: 'block'
        };
        const handle = (event: KeyboardEvent, down: boolean): void => {
            const key = event.key.toLowerCase(), field = keys[key];
            if (!field || !participating || (down && event.target instanceof HTMLElement
                && (/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName) || event.target.isContentEditable
                    || (event.target.tagName === 'BUTTON' && key === ' ')))) return;
            event.preventDefault();
            if (down) controls.current.set(`key-${key}`, { [field]: true });
            else controls.current.release(`key-${key}`);
        };
        const down = (event: KeyboardEvent): void => { handle(event, true); };
        const up = (event: KeyboardEvent): void => { handle(event, false); };
        const reset = (): void => {
            controls.current.reset(); joystickPointer.current = null;
            joystickKnob.current?.style.setProperty('transform', 'translate(0px, 0px)');
        };
        window.addEventListener('keydown', down); window.addEventListener('keyup', up); window.addEventListener('blur', reset);
        document.addEventListener('visibilitychange', reset);
        return () => {
            window.removeEventListener('keydown', down); window.removeEventListener('keyup', up); window.removeEventListener('blur', reset);
            document.removeEventListener('visibilitychange', reset); reset();
        };
    }, [participating, round.id]);
    useEffect(() => {
        if (data.finished) controls.current.reset();
    }, [data.finished]);
    const name = (id: string): string => players.find((player) => player.id === id)?.name ?? id;
    const disabled = !participating || data.finished;
    const moveJoystick = (event: React.PointerEvent<HTMLDivElement>): void => {
        if (joystickPointer.current !== event.pointerId) return;
        const bounds = event.currentTarget.getBoundingClientRect();
        const radius = Math.min(bounds.width, bounds.height) / 2;
        if (!radius) return;
        const dx = (event.clientX - bounds.left - bounds.width / 2) / radius;
        const dy = (event.clientY - bounds.top - bounds.height / 2) / radius;
        const length = Math.max(1, Math.hypot(dx, dy));
        const x = dx / length, y = dy / length;
        controls.current.set('joystick', joystickInput(x, y));
        joystickKnob.current?.style.setProperty('transform', `translate(${x * radius * .55}px, ${y * radius * .55}px)`);
    };
    const releaseJoystick = (event: React.PointerEvent<HTMLDivElement>): void => {
        if (joystickPointer.current !== event.pointerId) return;
        controls.current.release('joystick'); joystickPointer.current = null;
        joystickKnob.current?.style.setProperty('transform', 'translate(0px, 0px)');
    };
    const controlButton = (field: keyof FighterInput, label: string): React.ReactNode => <button key={field} type="button" disabled={disabled}
        className={`fighter-control fighter-control-${field}`} aria-label={label}
        onPointerDown={(event) => {
            event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId);
            controls.current.set(`pointer-${event.pointerId}`, { [field]: true });
        }}
        onPointerUp={(event) => { controls.current.release(`pointer-${event.pointerId}`); }}
        onPointerCancel={(event) => { controls.current.release(`pointer-${event.pointerId}`); }}
        onLostPointerCapture={(event) => { controls.current.release(`pointer-${event.pointerId}`); }}
        onKeyDown={(event) => {
            if (event.key === ' ' || event.key === 'Enter') {
                event.preventDefault(); event.stopPropagation();
                controls.current.set(`button-${field}-${event.key}`, { [field]: true });
            }
        }}
        onKeyUp={(event) => {
            if (event.key === ' ' || event.key === 'Enter') {
                event.preventDefault(); event.stopPropagation(); controls.current.release(`button-${field}-${event.key}`);
            }
        }}
        onBlur={() => {
            controls.current.release(`button-${field}- `); controls.current.release(`button-${field}-Enter`);
        }}>{label}</button>;
    return <section className="festive-fighters" aria-label="Festive Fighters">
        <p>Use the arcade stick to move, up to jump and down to block. Hold Jab or Special with another finger to attack.
            Keyboard: A / D or arrows to move, W / Up / Space to jump, J to jab, K for special, L / Down to block. Specials are close-range: get near your rival!</p>
        <div className="fighter-scoreboard" aria-label="Match health and timer">
            {data.order.map((id, side) => <div key={id} className={`fighter-health fighter-health-${side === 0 ? 'left' : 'right'}`}>
                <AvatarPortrait avatarId={players.find((player) => player.id === id)?.avatarId ?? (side ? 'chris' : 'harry')} />
                <div className="fighter-health-body">
                    <div className="fighter-health-label">
                        <span id={`fighter-name-${id}`}>{name(id)}{id === playerId ? ' (you)' : ''}</span>
                        <strong>{data.fighters[id]!.health}/100</strong>
                    </div>
                    <div className="fighter-health-track" role="meter" aria-labelledby={`fighter-name-${id}`}
                        aria-valuemin={0} aria-valuemax={100} aria-valuenow={data.fighters[id]!.health}>
                        <span className="fighter-health-fill" style={{ width: `${data.fighters[id]!.health}%` }} />
                    </div>
                </div>
            </div>)}
            <div className="fighter-clock">
                <span aria-hidden="true">K.O.</span>
                <output ref={timer} aria-label="Seconds remaining" aria-live="off">3</output>
            </div>
        </div>
        <p className="fighter-status" ref={status} role="status">Get ready!</p>
        <svg ref={viewport} className="fighter-arena" viewBox="0 0 800 360" role="img" aria-label="Snowy North Pole sparring arena">
            <path d="M0 0 H800 V360 H0 Z" fill="var(--night)" />
            <g stroke="var(--ink)" strokeWidth="3" strokeLinejoin="round">
                {[70, 260, 540, 730].map((x) => <g key={x}>
                    <path d={`M${x - 6} 280 V165 H${x + 6} V280 Z`} fill="var(--cocoa)" />
                    <path d={`M${x - 55} 230 L${x} 95 L${x + 55} 230 Z`} fill="var(--pine)" />
                    <path d={`M${x - 30} 166 L${x} 95 L${x + 30} 166 Q${x} 155 ${x - 30} 166 Z`} fill="var(--snow)" />
                </g>)}
                <path d="M0 275 Q150 258 300 275 T800 275 V360 H0 Z" fill="var(--snow)" />
                <path d="M0 312 H800" stroke="var(--ice)" strokeWidth="8" />
                <path d="M160 35 Q400 125 640 35" fill="none" stroke="var(--pine)" strokeWidth="8" />
                {[200, 300, 400, 500, 600].map((x, i) => <circle key={x} cx={x} cy={48 + (2 - Math.abs(2 - i)) * 14} r="7" fill={i % 2 ? 'var(--candy)' : 'var(--gold)'} />)}
            </g>
            {data.order.map((id, side) => <g key={id} ref={(node) => { if (node) figures.current.set(id, node); else figures.current.delete(id); }}
                transform={`translate(${initialFighters[id]!.x} ${300 - initialFighters[id]!.y})`}>
                <ellipse cy="3" rx="28" ry="5" fill="var(--ice)" />
                <g ref={(node) => { if (node) poses.current.set(id, node); else poses.current.delete(id); }}>
                    <svg x="-85" y="-150" width="250" height="150" viewBox={`0 ${characterSpriteRows[players.find((player) => player.id === id)?.avatarId ?? (side ? 'chris' : 'harry')] * 120} 200 120`}
                        className="fighter-sprite" overflow="hidden" aria-hidden="true"
                        ref={(node) => { if (node) sprites.current.set(id, node); else sprites.current.delete(id); }}>
                        <image href={`${import.meta.env.BASE_URL}sprites/fighter-characters.png`} width="3800" height="1440" />
                    </svg>
                    <path className="fighter-shield" d="M36 -105 Q73 -63 36 -20 Q15 -63 36 -105 Z" fill="var(--ice)" stroke="var(--ink)" strokeWidth="3" />
                </g>
                <text y="32" textAnchor="middle" className="fighter-name">{name(id)}{id === playerId ? ' (you)' : ''}</text>
            </g>)}
        </svg>
        {data.finished && <p className="fighter-result" role="status">{data.winners.length > 1 ? 'Draw!' : `${name(data.winners[0]!)} wins!`}</p>}
        {!participating && <p>{data.teams?.some((team) => team.includes(playerId))
            ? data.fighters[playerId]!.health ? 'You will enter if your teammate is knocked out.' : 'You have been knocked out.'
            : props.tiebreak ? 'You are watching the tiebreak.' : 'You are spectating. Join the next round to play.'}</p>}
        <div className="fighter-controls" aria-label="Fighter controls">
            <div className="fighter-movement" role="group" aria-label="Arcade joystick and movement buttons">
                <div className="fighter-joystick" aria-hidden="true" data-disabled={disabled}
                    onPointerDown={(event) => {
                        if (disabled || joystickPointer.current !== null) return;
                        event.preventDefault(); joystickPointer.current = event.pointerId;
                        event.currentTarget.setPointerCapture(event.pointerId); moveJoystick(event);
                    }}
                    onPointerMove={moveJoystick} onPointerUp={releaseJoystick}
                    onPointerCancel={releaseJoystick} onLostPointerCapture={releaseJoystick}>
                    <span className="fighter-joystick-guide">↑<br />←&nbsp; →<br />↓</span>
                    <span ref={joystickKnob} className="fighter-joystick-knob" />
                </div>
                <div className="fighter-directions">
                    {controlButton('left', 'Move left')}{controlButton('jump', 'Jump')}{controlButton('right', 'Move right')}
                </div>
            </div>
            <div className="fighter-action-buttons" role="group" aria-label="Arcade action buttons">
                {controlButton('jab', 'Jab')}{controlButton('special', 'Special')}{controlButton('block', 'Block')}
            </div>
        </div>
    </section>;
}

export const festiveFighters: GamePlugin = {
    id: 'festive-fighters',
    name: 'Festive Fighters',
    mode: '1v1',
    playerCount: 2,
    createRound,
    addPlayer: (round) => round,
    play: (round, id, action) => {
        const data = fighterState(round);
        if (data.finished || !data.order.includes(id) || Date.now() >= data.endsAt) return null;
        const commands = decodeFighterCommands(action);
        if (!commands) return null;
        const queue = data.queues[id]!;
        const last = queue.at(-1)?.sequence ?? data.fighters[id]!.sequence;
        const fresh = commands.filter((command) => command.sequence > last);
        if (!fresh.length || fresh[0]!.sequence !== last + 1 || queue.length + fresh.length > FIGHTER_MAX_PENDING) return null;
        return { round: { ...round, data: { ...data, queues: { ...data.queues, [id]: [...queue, ...fresh] } } }, points: 0 };
    },
    tick: (round, now) => {
        const previous = fighterState(round);
        if (previous.finished || now < previous.startsAt || (now - previous.time < LOBBY_STEP * 1000 && now < previous.endsAt)) return null;
        const data = structuredClone(previous);
        data.time = Math.max(data.time, data.startsAt);
        const steps = Math.min(15, Math.floor((Math.min(now, data.endsAt) - data.time + 1e-6) / (LOBBY_STEP * 1000)));
        for (let i = 0; i < steps; i++) {
            const commands = Object.fromEntries(data.order.map((id) => [id, data.queues[id]!.shift()]));
            data.fighters = { ...data.fighters, ...stepFight(data.fighters, data.order, commands) };
            data.time += LOBBY_STEP * 1000;
            if (data.teams) {
                for (let side = 0; side < 2; side++) {
                    const active = data.order[side]!;
                    if (data.fighters[active]!.health > 0) continue;
                    data.queues[active] = [];
                    const replacement = data.teams[side]!.find((id) => data.fighters[id]!.health > 0);
                    if (replacement) data.order[side] = replacement;
                }
            }
            if (data.order.some((id) => data.fighters[id]!.health === 0)) { data.finished = true; break; }
        }
        data.finished ||= now >= data.endsAt;
        if (!data.finished) return { round: { ...round, data } };
        const sides = data.teams ?? data.order.map((id) => [id]);
        const values = sides.map((team) => team.reduce((sum, id) => sum + data.fighters[id]!.health, 0));
        const best = Math.max(...values);
        data.winners = data.order.filter((_, side) => values[side] === best);
        data.queues = Object.fromEntries(Object.keys(data.queues).map((id) => [id, []]));
        return { round: { ...round, data }, placements: rankCompetitors(sides.map((players, side) => ({ players, value: values[side]! }))) };
    },
    previewBotAction: (round, id) => {
        const data = fighterState(round), body = data.fighters[id];
        if (data.finished || !body || data.queues[id]!.length) return null;
        const rival = data.fighters[data.order.find((value) => value !== id)!]!;
        const distance = Math.abs(rival.x - body.x);
        const beat = Math.floor((data.time - data.startsAt) / 500);
        const block = Boolean(rival.attack) && distance < 125 && beat % 3 === 0;
        const input: FighterInput = {
            left: distance > 75 && rival.x < body.x, right: distance > 75 && rival.x > body.x,
            jump: beat % 9 === 6 && distance < 170, jab: distance < 90 && beat % 2 === 0,
            special: distance < 120 && beat % 2 !== 0, block
        };
        return encodeFighterCommands(Array.from({ length: 6 }, (_, index) => ({ sequence: body.sequence + index + 1, input })));
    },
    PlayerView: FightersView
};
