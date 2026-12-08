import type { Vector } from './iceBump';

/** Aim in the player's view: x is launch to the right, z is launch forward (toward the rink centre). */
export const MAX_PULL_PX = 100;

export function edgeProximity(x: number, z: number, radius: number): number {
    return Math.min(1, Math.hypot(x, z) / radius);
}

export function wingFlapsPerSecond(x: number, z: number, radius: number): number {
    const proximity = edgeProximity(x, z, radius);
    return 1.5 + 6 * proximity * proximity;
}

/** Dragging away from the target stretches the sling; the penguin launches the opposite way. */
export function pullToAim(dx: number, dy: number): Vector {
    const length = Math.hypot(dx, dy), scale = length > MAX_PULL_PX ? MAX_PULL_PX / length : 1;
    return { x: -dx * scale / MAX_PULL_PX || 0, z: dy * scale / MAX_PULL_PX || 0 };
}

export function limitAim(aim: Vector): Vector {
    const length = Math.hypot(aim.x, aim.z);
    return length > 1 ? { x: aim.x / length, z: aim.z / length } : aim;
}

/** Converts a view-relative aim to a world vector, given the camera's ground-plane forward direction. */
export function aimToWorld(forward: Vector, aim: Vector): Vector {
    return { x: forward.x * aim.z - forward.z * aim.x, z: forward.z * aim.z + forward.x * aim.x };
}

export function wrapAngle(angle: number): number {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
}
