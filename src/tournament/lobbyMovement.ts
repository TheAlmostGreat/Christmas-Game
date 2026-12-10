import { LOBBY_STEP, LOBBY_WIDTH, lobbyBody, podiumX, stepLobbyBody, type LobbyBodies, type LobbyBody, type LobbyInput, type LobbyPosition } from './lobbyPhysics';
import type { Player } from './types';

const idle: LobbyInput = { left: false, right: false, jump: false };
const MAX_PENDING = 180;
export const LOBBY_SEND_MS = 250;
export interface LobbyCommand { sequence: number; input: LobbyInput }
export interface LobbyInputBatch { sequence: number; buttons: number[] }

export function encodeLobbyCommands(commands: readonly LobbyCommand[]): LobbyInputBatch {
    if (!commands.length) throw new Error('Cannot send an empty lobby input batch.');
    return { sequence: commands[0]!.sequence, buttons: commands.map(({ input }) => Number(input.left) | Number(input.right) << 1 | Number(input.jump) << 2) };
}

export function decodeLobbyCommands(value: unknown): LobbyCommand[] | null {
    if (typeof value !== 'object' || value === null || !('sequence' in value) || !('buttons' in value)
        || typeof value.sequence !== 'number' || !Number.isSafeInteger(value.sequence) || value.sequence < 1
        || !Array.isArray(value.buttons) || !value.buttons.length || value.buttons.length > MAX_PENDING
        || !Number.isSafeInteger(value.sequence + value.buttons.length)
        || !value.buttons.every((buttons: unknown) => typeof buttons === 'number' && Number.isInteger(buttons) && buttons >= 0 && buttons <= 7)) return null;
    const sequence = value.sequence;
    return value.buttons.map((buttons: number, index) => ({
        sequence: sequence + index,
        input: { left: Boolean(buttons & 1), right: Boolean(buttons & 2), jump: Boolean(buttons & 4) }
    }));
}

/** Repeated batches carry unacknowledged ticks, so replacing an older packet cannot lose a tap. */
export class LobbySimulation {
    bodies: LobbyBodies = {};
    private queues = new Map<string, LobbyCommand[]>();
    private budgets = new Map<string, number>();
    private silence = new Map<string, number>();

    enqueue(id: string, commands: readonly LobbyCommand[]): void {
        if (commands.length > MAX_PENDING) throw new Error('Too many pending lobby inputs.');
        const queue = this.queues.get(id) ?? [];
        const last = queue.at(-1)?.sequence ?? this.bodies[id]?.sequence ?? 0;
        const fresh = commands.filter((command) => command.sequence > last);
        if (queue.length + fresh.length > MAX_PENDING) throw new Error('Too many pending lobby inputs.');
        queue.push(...fresh);
        this.queues.set(id, queue);
        if (fresh.length) this.silence.set(id, 0);
    }

    remove(id: string): void {
        this.bodies = Object.fromEntries(Object.entries(this.bodies).filter(([key]) => key !== id));
        this.queues.delete(id); this.budgets.delete(id); this.silence.delete(id);
    }

    clearInputs(): void {
        this.queues.clear(); this.budgets.clear(); this.silence.clear();
    }

    advance(players: readonly Player[], dt: number): void {
        const connected = players.filter((player) => player.connected);
        for (const id of Object.keys(this.bodies)) if (!connected.some((player) => player.id === id)) this.remove(id);
        connected.forEach((player, index) => {
            this.bodies[player.id] ??= lobbyBody({ x: podiumX(index), y: 0 });
            this.budgets.set(player.id, Math.min(.5, (this.budgets.get(player.id) ?? 0) + Math.max(0, Math.min(dt, .25))));
            this.silence.set(player.id, (this.silence.get(player.id) ?? 0) + Math.max(0, dt));
        });
        for (let tick = 0; tick < 30; tick++) {
            const previous = this.bodies;
            const next = { ...previous };
            const supports = Object.values(previous);
            let stepped = false;
            for (const player of connected) {
                const budget = this.budgets.get(player.id) ?? 0;
                if (budget + 1e-9 < LOBBY_STEP) continue;
                const command = this.queues.get(player.id)?.shift();
                if (!command && (this.silence.get(player.id) ?? 0) < .75) continue;
                const body = previous[player.id]!;
                next[player.id] = { ...stepLobbyBody(body, command?.input ?? idle, LOBBY_STEP, supports),
                    sequence: command?.sequence ?? body.sequence };
                this.budgets.set(player.id, budget - LOBBY_STEP);
                stepped = true;
            }
            this.bodies = next;
            if (!stepped) break;
        }
    }
}

export class LobbyPrediction {
    body: LobbyBody;
    private commands: LobbyCommand[] = [];
    private nextSequence: number;
    private correction = { x: 0, y: 0 };

    constructor(position: LobbyPosition) {
        this.body = lobbyBody(position);
        this.nextSequence = this.body.sequence + 1;
    }

    get pending(): readonly LobbyCommand[] { return this.commands; }
    get stalled(): boolean { return this.commands.length >= MAX_PENDING; }

    step(input: LobbyInput, supports: readonly LobbyPosition[]): void {
        if (this.stalled) return;
        const command = { sequence: this.nextSequence++, input: { ...input } };
        this.commands.push(command);
        this.body = { ...stepLobbyBody(this.body, input, LOBBY_STEP, supports), sequence: command.sequence };
    }

    reconcile(position: LobbyPosition, supports: readonly LobbyPosition[]): void {
        const sequence = position.sequence ?? 0;
        if (sequence < this.body.sequence - this.commands.length) return;
        const before = this.display(0);
        this.commands = this.commands.filter((command) => command.sequence > sequence);
        this.nextSequence = Math.max(this.nextSequence, sequence + 1);
        this.body = lobbyBody(position);
        for (const command of this.commands) {
            this.body = { ...stepLobbyBody(this.body, command.input, LOBBY_STEP, supports), sequence: command.sequence };
        }
        const x = before.x - this.body.x, y = before.y - this.body.y;
        this.correction = Math.hypot(x, y) < 200 ? { x, y } : { x: 0, y: 0 };
    }

    display(dt: number, ahead = 0): LobbyPosition {
        const decay = Math.exp(-dt * 18);
        this.correction.x *= decay; this.correction.y *= decay;
        if (this.stalled) ahead = 0;
        return { ...this.body, x: Math.max(36, Math.min(LOBBY_WIDTH - 36, this.body.x + this.correction.x
            + (this.body.moving ? this.body.facing * 220 * ahead : 0))),
            y: Math.max(0, this.body.y + this.correction.y + this.body.vy * ahead), moving: !this.stalled && this.body.moving };
    }
}

interface MotionSample { time: number; position: LobbyPosition }
export class LobbyInterpolation {
    private tracks = new Map<string, MotionSample[]>();
    private offset = Infinity;
    private renderOffset = Infinity;
    private sampledAt: number | undefined;
    private lastTime = -Infinity;

    push(positions: Record<string, LobbyPosition>, time: number, received: number): void {
        if (time <= this.lastTime) return;
        this.lastTime = time;
        this.offset = Math.min(this.offset, received - time);
        if (!Number.isFinite(this.renderOffset)) this.renderOffset = this.offset;
        for (const id of this.tracks.keys()) if (!positions[id]) this.tracks.delete(id);
        for (const [id, position] of Object.entries(positions)) {
            let track = this.tracks.get(id) ?? [];
            const last = track.at(-1);
            let sampleTime = time;
            if (last && position.sequence !== undefined && last.position.sequence !== undefined) {
                const ticks = position.sequence - last.position.sequence;
                if (!ticks && position.x === last.position.x && position.y === last.position.y
                    && position.moving === last.position.moving && position.grounded === last.position.grounded) continue;
                // Input batches advance in bursts; acknowledgements retain the actual 60 Hz simulation timeline.
                if (ticks > 0 && ticks <= MAX_PENDING) sampleTime = last.time + ticks * LOBBY_STEP * 1000;
                if (ticks < 0 || Math.abs(sampleTime - time) > 1000) { track = []; sampleTime = time; }
            }
            track.push({ position, time: Math.max(sampleTime, (track.at(-1)?.time ?? -Infinity) + .001) });
            if (track.length > 12) track.shift();
            this.tracks.set(id, track);
        }
    }

    sample(now: number): Record<string, LobbyPosition> {
        if (!Number.isFinite(this.renderOffset)) return {};
        const dt = this.sampledAt === undefined ? 0 : Math.max(0, Math.min(.1, (now - this.sampledAt) / 1000));
        this.sampledAt = now;
        this.renderOffset += (this.offset - this.renderOffset) * (1 - Math.exp(-dt * 2));
        const target = now - this.renderOffset - 300;
        return Object.fromEntries([...this.tracks].map(([id, track]) => {
            let before = track[0]!;
            for (const after of track.slice(1)) {
                if (after.time >= target) {
                    const amount = Math.max(0, Math.min(1, (target - before.time) / (after.time - before.time)));
                    const start = before.position, end = after.position;
                    return [id, { ...start, x: start.x + (end.x - start.x) * amount, y: start.y + (end.y - start.y) * amount,
                        moving: start.x !== end.x, grounded: start.grounded !== false && end.grounded !== false && start.y === end.y }];
                }
                before = after;
            }
            // Briefly bridge a late packet, then freeze rather than extrapolating indefinitely.
            const elapsed = Math.max(0, Math.min(.1, (target - before.time) / 1000));
            const position = before.position;
            return [id, { ...position,
                x: Math.max(36, Math.min(LOBBY_WIDTH - 36, position.x + (position.moving ? (position.facing ?? 1) * 220 * elapsed : 0))),
                y: Math.max(0, position.y + (position.vy ?? 0) * elapsed - (position.grounded === false ? 525 * elapsed * elapsed : 0)) }];
        }));
    }
}
