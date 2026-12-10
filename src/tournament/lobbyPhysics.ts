import type { Player } from './types';

export const LOBBY_WIDTH = 10000;
export const CHARACTER_HEIGHT = 100;
export const LOBBY_STEP = 1 / 60;
export interface LobbyPosition {
    x: number; y: number; facing?: -1 | 1; moving?: boolean; grounded?: boolean;
    vy?: number; jumpHeld?: boolean; sequence?: number;
}
export interface LobbyInput { left: boolean; right: boolean; jump: boolean }
export interface LobbyBody extends LobbyPosition { vy: number; grounded: boolean; jumpHeld: boolean; facing: -1 | 1; moving: boolean; sequence: number }
export type LobbyBodies = Record<string, LobbyBody>;

export function isLobbyInput(value: unknown): value is LobbyInput {
    if (!value || typeof value !== 'object') return false;
    const input = value as Record<string, unknown>;
    return typeof input['left'] === 'boolean' && typeof input['right'] === 'boolean' && typeof input['jump'] === 'boolean';
}

export function podiumX(index: number): number { return 100 + index * 195; }

export function lobbyBody(position: LobbyPosition): LobbyBody {
    return { ...position, vy: position.vy ?? 0, grounded: position.grounded ?? position.y === 0,
        jumpHeld: position.jumpHeld ?? false, facing: position.facing ?? 1, moving: position.moving ?? false, sequence: position.sequence ?? 0 };
}

export function stepLobbyBody(body: LobbyBody, input: LobbyInput, dt: number, supports: readonly LobbyPosition[]): LobbyBody {
    const elapsed = Math.max(0, Math.min(dt, .05));
    const direction = Number(input.right) - Number(input.left);
    const x = Math.max(36, Math.min(LOBBY_WIDTH - 36, body.x + direction * 220 * elapsed));
    let vy = body.vy;
    if (input.jump && !body.jumpHeld && body.grounded) vy = 550;
    vy -= 1050 * elapsed;
    let y = body.y + vy * elapsed;
    let grounded = false;
    if (vy <= 0) {
        let floor = 0;
        for (const support of supports) {
            if (Math.abs(x - support.x) < 30 && body.y >= support.y + CHARACTER_HEIGHT - 2
                && y <= support.y + CHARACTER_HEIGHT) floor = Math.max(floor, support.y + CHARACTER_HEIGHT);
        }
        if (y <= floor) { y = floor; vy = 0; grounded = true; }
    }
    return { x, y, vy, grounded, jumpHeld: input.jump, sequence: body.sequence,
        facing: direction === 0 ? body.facing : direction > 0 ? 1 : -1, moving: x !== body.x };
}

export function stepLobby(bodies: LobbyBodies, players: readonly Player[], inputs: ReadonlyMap<string, LobbyInput>, dt: number): LobbyBodies {
    const next: LobbyBodies = {};
    const connected = players.filter((player) => player.connected);
    connected.forEach((player, index) => {
        const body = bodies[player.id] ?? lobbyBody({ x: podiumX(index), y: 0 });
        const input = inputs.get(player.id) ?? { left: false, right: false, jump: false };
        const supports = connected.filter((other) => other.id !== player.id).flatMap((other) => bodies[other.id] ? [bodies[other.id]!] : []);
        next[player.id] = stepLobbyBody(body, input, dt, supports);
    });
    return next;
}

export function lobbyPositions(bodies: LobbyBodies): Record<string, LobbyPosition> {
    return Object.fromEntries(Object.entries(bodies).map(([id, body]) => [id,
        { x: body.x, y: body.y, facing: body.facing, moving: body.moving, grounded: body.grounded,
            vy: body.vy, jumpHeld: body.jumpHeld, sequence: body.sequence }]));
}
