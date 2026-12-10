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

export function joystickAim(x: number, y: number): Vector { return { x, z: -y }; }

/** Converts a view-relative aim to a world vector, given the camera's ground-plane forward direction. */
export function aimToWorld(forward: Vector, aim: Vector): Vector {
    return { x: forward.x * aim.z - forward.z * aim.x, z: forward.z * aim.z + forward.x * aim.x };
}

export function wrapAngle(angle: number): number {
    return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export interface SkyPalette {
    zenith: number; horizon: number; water: number; ice: number;
    sun: number; sunIntensity: number; ambient: number;
    /** Unit direction toward the light source (sun by day, moon by night). */
    light: { x: number; y: number; z: number };
    /** -1 at midnight, 0 at sunrise/sunset, 1 at noon. */
    elevation: number;
}
type Colors = Omit<SkyPalette, 'light' | 'elevation'>;
const DAY: Colors = { zenith: 0x4fa8ea, horizon: 0xd4f0ff, water: 0x2f8fc4, ice: 0xc9f0fb, sun: 0xfff6e2, sunIntensity: 2.8, ambient: 3 };
const GOLDEN: Colors = { zenith: 0x7a86cf, horizon: 0xffa868, water: 0x4a7fb0, ice: 0xf6d9cf, sun: 0xffb36b, sunIntensity: 2.4, ambient: 2.6 };
const NIGHT: Colors = { zenith: 0x13224a, horizon: 0x3a5590, water: 0x24497a, ice: 0xa9c8ec, sun: 0xc4d2ff, sunIntensity: 1.5, ambient: 2 };

export function mixColor(a: number, b: number, t: number): number {
    const channel = (shift: number): number => Math.round(((a >> shift) & 255) + (((b >> shift) & 255) - ((a >> shift) & 255)) * t);
    return (channel(16) << 16) | (channel(8) << 8) | channel(0);
}
function mix(a: Colors, b: Colors, t: number): Colors {
    return {
        zenith: mixColor(a.zenith, b.zenith, t), horizon: mixColor(a.horizon, b.horizon, t), water: mixColor(a.water, b.water, t),
        ice: mixColor(a.ice, b.ice, t), sun: mixColor(a.sun, b.sun, t),
        sunIntensity: a.sunIntensity + (b.sunIntensity - a.sunIntensity) * t, ambient: a.ambient + (b.ambient - a.ambient) * t
    };
}

/** Sky, water and light for a local clock time in hours (0-24): sunrise at 6, noon at 12, sunset at 18. */
export function skyAt(hours: number): SkyPalette {
    const angle = (((hours % 24) + 24) % 24 - 6) / 12 * Math.PI;
    const elevation = Math.sin(angle);
    const colors = elevation >= .3 ? DAY
        : elevation >= 0 ? mix(GOLDEN, DAY, elevation / .3)
            : elevation >= -.25 ? mix(GOLDEN, NIGHT, -elevation / .25) : NIGHT;
    // Sun travels east (+x) to west (-x); the moon is opposite. Keep the light above the horizon.
    const across = elevation >= 0 ? Math.cos(angle) : -Math.cos(angle);
    const up = Math.max(.3, Math.abs(elevation));
    const length = Math.hypot(across, up, .6);
    return { ...colors, light: { x: across / length, y: up / length, z: -.6 / length }, elevation };
}
