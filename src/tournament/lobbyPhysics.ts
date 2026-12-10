import type { Player } from './types';

export const LOBBY_WIDTH = 10000;
export const CHARACTER_HEIGHT = 100;
export interface LobbyPosition { x: number; y: number; facing?: -1 | 1; moving?: boolean; grounded?: boolean }
export interface LobbyInput { left: boolean; right: boolean; jump: boolean }
interface Body extends LobbyPosition { vy: number; grounded: boolean; jumpHeld: boolean; facing: -1 | 1; moving: boolean }
export type LobbyBodies = Record<string, Body>;

export function isLobbyInput(value: unknown): value is LobbyInput {
    if (!value || typeof value !== 'object') return false;
    const input = value as Record<string, unknown>;
    return typeof input['left'] === 'boolean' && typeof input['right'] === 'boolean' && typeof input['jump'] === 'boolean';
}

export function podiumX(index: number): number { return 100 + index * 195; }

export function stepLobby(bodies: LobbyBodies, players: readonly Player[], inputs: ReadonlyMap<string, LobbyInput>, dt: number): LobbyBodies {
    const next: LobbyBodies = {};
    const connected = players.filter((player) => player.connected);
    const elapsed = Math.max(0, Math.min(dt, .05));
    connected.forEach((player, index) => {
        const body = bodies[player.id] ?? { x: podiumX(index), y: 0, vy: 0, grounded: true, jumpHeld: false, facing: 1 };
        const input = inputs.get(player.id) ?? { left: false, right: false, jump: false };
        const direction = Number(input.right) - Number(input.left);
        const x = Math.max(36, Math.min(LOBBY_WIDTH - 36, body.x + direction * 220 * elapsed));
        let vy = body.vy;
        if (input.jump && !body.jumpHeld && body.grounded) vy = 550;
        vy -= 1050 * elapsed;
        let y = body.y + vy * elapsed;
        let grounded = false;
        if (vy <= 0) {
            let floor = 0;
            for (const other of connected) {
                if (other.id === player.id) continue;
                const support = bodies[other.id];
                if (support && Math.abs(x - support.x) < 30 && body.y >= support.y + CHARACTER_HEIGHT - 2
                    && y <= support.y + CHARACTER_HEIGHT) floor = Math.max(floor, support.y + CHARACTER_HEIGHT);
            }
            if (y <= floor) { y = floor; vy = 0; grounded = true; }
        }
        next[player.id] = { x, y, vy, grounded, jumpHeld: input.jump,
            facing: direction === 0 ? body.facing : direction > 0 ? 1 : -1, moving: x !== body.x };
    });
    return next;
}

export function lobbyPositions(bodies: LobbyBodies): Record<string, LobbyPosition> {
    return Object.fromEntries(Object.entries(bodies).map(([id, body]) => [id,
        { x: body.x, y: body.y, facing: body.facing, moving: body.moving, grounded: body.grounded }]));
}
