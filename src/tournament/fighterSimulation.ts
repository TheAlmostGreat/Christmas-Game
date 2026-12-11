import { lobbyBody, LOBBY_STEP, stepLobbyBody, type LobbyBody, type LobbyInput } from './lobbyPhysics';
import type { Round } from './types';

export const FIGHTER_WIDTH = 800;
export const FIGHTER_DURATION = 60_000;
export const FIGHTER_COUNTDOWN = 3_000;
export const FIGHTER_MAX_PENDING = 180;
export interface FighterInput extends LobbyInput { jab: boolean; special: boolean; block: boolean }
export interface FighterCommand { sequence: number; input: FighterInput }
export interface FighterBatch { sequence: number; buttons: number[] }
export interface Fighter extends LobbyBody {
    health: number;
    attack: 'jab' | 'special' | null;
    attackTicks: number;
    cooldown: number;
    stun: number;
    blocking: boolean;
    hit: boolean;
    queuedAttack: 'jab' | 'special' | null;
    bufferTicks: number;
    jabHeld: boolean;
    specialHeld: boolean;
}
export interface FighterState {
    order: string[];
    /** Ordered rosters for a final-podium team tiebreak; order holds the active fighters. */
    teams?: string[][];
    fighters: Record<string, Fighter>;
    queues: Record<string, FighterCommand[]>;
    startsAt: number;
    endsAt: number;
    time: number;
    finished: boolean;
    winners: string[];
}
export const idleFighterInput: FighterInput = { left: false, right: false, jump: false, jab: false, special: false, block: false };
export const fighterState = (round: Round): FighterState => round.data as FighterState;

export function createFighter(x: number, facing: -1 | 1): Fighter {
    return { ...lobbyBody({ x, y: 0, facing }), health: 100, attack: null, attackTicks: 0,
        cooldown: 0, stun: 0, blocking: false, hit: false, queuedAttack: null, bufferTicks: 0, jabHeld: false, specialHeld: false };
}

export const fighterAttackTiming = {
    jab: { duration: 18, cooldown: 26, activeStart: 13, activeEnd: 10 },
    special: { duration: 30, cooldown: 46, activeStart: 20, activeEnd: 16 }
} as const;

export function encodeFighterCommands(commands: readonly FighterCommand[]): FighterBatch {
    if (!commands.length) throw new Error('Cannot send empty fighter inputs.');
    return { sequence: commands[0]!.sequence, buttons: commands.map(({ input }) =>
        Number(input.left) | Number(input.right) << 1 | Number(input.jump) << 2
        | Number(input.jab) << 3 | Number(input.special) << 4 | Number(input.block) << 5) };
}

export function decodeFighterCommands(value: unknown): FighterCommand[] | null {
    if (typeof value !== 'object' || value === null || !('sequence' in value) || !('buttons' in value)
        || !Number.isSafeInteger(value.sequence) || typeof value.sequence !== 'number' || value.sequence < 1
        || !Array.isArray(value.buttons) || !value.buttons.length || value.buttons.length > FIGHTER_MAX_PENDING
        || !Number.isSafeInteger(value.sequence + value.buttons.length)
        || !value.buttons.every((button: unknown) => typeof button === 'number' && Number.isInteger(button) && button >= 0 && button < 64)) return null;
    const sequence = value.sequence;
    return value.buttons.map((button: number, index) => ({ sequence: sequence + index, input: {
        left: Boolean(button & 1), right: Boolean(button & 2), jump: Boolean(button & 4),
        jab: Boolean(button & 8), special: Boolean(button & 16), block: Boolean(button & 32)
    } }));
}

/** Shared 60 Hz movement and attack wind-up, used by host authority and local prediction. */
export function stepFighter(body: Fighter, input: FighterInput): Fighter {
    const next = { ...body, cooldown: Math.max(0, body.cooldown - 1), stun: Math.max(0, body.stun - 1),
        attackTicks: Math.max(0, body.attackTicks - 1), blocking: false,
        bufferTicks: Math.max(0, body.bufferTicks - 1), jabHeld: input.jab, specialHeld: input.special };
    if (!next.bufferTicks) next.queuedAttack = null;
    // A short press during recovery must survive until the next legal swing.
    if (input.special && !body.specialHeld || input.jab && !body.jabHeld) {
        next.queuedAttack = input.special ? 'special' : 'jab';
        next.bufferTicks = fighterAttackTiming.special.cooldown;
    }
    if (!next.attackTicks) { next.attack = null; next.hit = false; }
    next.blocking = input.block && body.grounded && !body.stun && !next.attack;
    const locked = body.stun > 0 || next.blocking || next.attack !== null;
    Object.assign(next, stepLobbyBody(body, locked ? idleFighterInput : input, LOBBY_STEP, []), { jumpHeld: input.jump });
    next.x = Math.min(FIGHTER_WIDTH - 36, next.x);
    if (!body.stun && !next.blocking && !next.cooldown && !next.attack && (next.queuedAttack || input.jab || input.special)) {
        next.attack = next.queuedAttack ?? (input.special ? 'special' : 'jab');
        next.attackTicks = fighterAttackTiming[next.attack].duration;
        next.cooldown = fighterAttackTiming[next.attack].cooldown;
        next.hit = false;
        next.queuedAttack = null;
        next.bufferTicks = 0;
    }
    return next;
}

function separate(a: Fighter, b: Fighter): void {
    if (Math.abs(a.y - b.y) >= 85 || Math.abs(a.x - b.x) >= 48) return;
    const sign = a.x <= b.x ? -1 : 1;
    const overlap = (48 - Math.abs(a.x - b.x)) / 2;
    a.x = Math.max(36, Math.min(FIGHTER_WIDTH - 36, a.x + sign * overlap));
    b.x = Math.max(36, Math.min(FIGHTER_WIDTH - 36, b.x - sign * overlap));
    const remaining = 48 - Math.abs(a.x - b.x);
    if (remaining > 0) {
        if (a.x === 36 || a.x === FIGHTER_WIDTH - 36) b.x -= sign * remaining;
        else a.x += sign * remaining;
    }
}

/** Resolve both hits before applying either, so simultaneous attacks can trade or draw. */
export function stepFight(fighters: Record<string, Fighter>, order: readonly string[], commands: Record<string, FighterCommand | undefined>): Record<string, Fighter> {
    const next = Object.fromEntries(order.map((id) => {
        const command = commands[id];
        const body = stepFighter(fighters[id]!, command?.input ?? idleFighterInput);
        body.sequence = command?.sequence ?? body.sequence;
        return [id, body];
    }));
    const a = next[order[0]!]!, b = next[order[1]!]!;
    separate(a, b);
    if (!a.attack && !a.stun) a.facing = a.x <= b.x ? 1 : -1;
    if (!b.attack && !b.stun) b.facing = b.x <= a.x ? 1 : -1;
    const hits: { target: Fighter; source: Fighter; damage: number; blocked: boolean }[] = [];
    for (const [source, target] of [[a, b], [b, a]]) {
        if (!source || !target || !source.attack || source.hit || source.stun) continue;
        const timing = fighterAttackTiming[source.attack];
        const active = source.attackTicks <= timing.activeStart && source.attackTicks >= timing.activeEnd;
        const distance = (target.x - source.x) * source.facing;
        if (!active || distance < 0 || distance > (source.attack === 'jab' ? 88 : 120) || Math.abs(source.y - target.y) > 65) continue;
        source.hit = true;
        const blocked = target.blocking && target.facing === -source.facing;
        hits.push({ target, source, damage: blocked ? 0 : source.attack === 'jab' ? 8 : 15, blocked });
    }
    for (const { target, source, damage, blocked } of hits) {
        target.health = Math.max(0, target.health - damage);
        target.x = Math.max(36, Math.min(FIGHTER_WIDTH - 36, target.x + source.facing * (blocked ? 8 : 24)));
        if (!blocked) { target.stun = 14; target.attack = null; target.attackTicks = 0; target.blocking = false; }
    }
    return next;
}

export class FighterPrediction {
    body: Fighter;
    pending: FighterCommand[] = [];
    private sequence: number;
    private correction = { x: 0, y: 0 };

    constructor(body: Fighter) { this.body = { ...body }; this.sequence = body.sequence + 1; }
    get stalled(): boolean { return this.pending.length >= FIGHTER_MAX_PENDING; }
    step(input: FighterInput): void {
        if (this.stalled) return;
        const command = { sequence: this.sequence++, input: { ...input } };
        this.pending.push(command);
        this.body = { ...stepFighter(this.body, input), sequence: command.sequence };
    }
    reconcile(body: Fighter): void {
        if (body.sequence < this.body.sequence - this.pending.length) return;
        const before = this.display(0);
        this.pending = this.pending.filter((command) => command.sequence > body.sequence);
        this.sequence = Math.max(this.sequence, body.sequence + 1);
        this.body = { ...body };
        for (const command of this.pending) this.body = { ...stepFighter(this.body, command.input), sequence: command.sequence };
        const x = before.x - this.body.x, y = before.y - this.body.y;
        this.correction = Math.hypot(x, y) < 160 ? { x, y } : { x: 0, y: 0 };
    }
    display(dt: number): Fighter {
        const decay = Math.exp(-dt * 18);
        this.correction.x *= decay; this.correction.y *= decay;
        return { ...this.body, x: Math.max(36, Math.min(FIGHTER_WIDTH - 36, this.body.x + this.correction.x)),
            y: Math.max(0, this.body.y + this.correction.y) };
    }
}
