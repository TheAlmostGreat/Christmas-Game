import type { CSSProperties } from 'react';
import '../styles/snowfall.css';

interface SnowfallProps {
    seed: string;
    enabled?: boolean;
}

/** Returns the same weather choice for every client using the same round seed. */
export function shouldSnow(seed: string): boolean {
    let hash = 2166136261;
    for (let i = 0; i < seed.length; i++) {
        hash = Math.imul(hash ^ seed.charCodeAt(i), 16777619);
    }
    hash ^= hash >>> 16;
    hash = Math.imul(hash, 0x7feb352d);
    hash ^= hash >>> 15;
    hash = Math.imul(hash, 0x846ca68b);
    hash ^= hash >>> 16;
    return (hash >>> 0) / 0x100000000 < 0.4;
}

const flakes = Array.from({ length: 28 }, (_, index) => ({
    left: `${(index * 37 + 11) % 100}%`,
    size: `${3 + (index * 7) % 5}px`,
    duration: `${7 + (index * 13) % 8}s`,
    delay: `-${(index * 17) % 14}s`,
    drift: `${(index % 2 === 0 ? 1 : -1) * (12 + index % 20)}px`,
}));

/** The parent should be positioned; disabling snowfall does not change the seed's weather choice. */
export default function Snowfall({ seed, enabled = true }: SnowfallProps): React.ReactNode {
    if (!enabled || !shouldSnow(seed)) return null;

    return (
        <div className="snowfall" aria-hidden="true">
            {flakes.map((flake, index) => (
                <span
                    className="snowfall__flake"
                    key={index}
                    style={{
                        left: flake.left,
                        '--snow-size': flake.size,
                        '--snow-duration': flake.duration,
                        '--snow-delay': flake.delay,
                        '--snow-drift': flake.drift,
                    } as CSSProperties}
                />
            ))}
        </div>
    );
}
