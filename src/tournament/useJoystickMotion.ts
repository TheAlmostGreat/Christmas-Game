import { useEffect, useLayoutEffect, useRef } from 'react';
import { useArcadeJoystick } from './ArcadeJoystick';
import type { JoystickVector } from './ArcadeJoystick';

/** Sample held analog movement without waiting for another pointer event or render. */
export function useJoystickMotion(move: (vector: JoystickVector) => void, enabled = true): (vector: JoystickVector) => void {
    const { vector, onChange } = useArcadeJoystick();
    const latest = useRef(move);
    useLayoutEffect(() => { latest.current = move; if (!enabled) onChange({ x: 0, y: 0 }); }, [move, enabled, onChange]);
    useEffect(() => {
        const timer = window.setInterval(() => {
            if (!document.hidden && (vector.current.x || vector.current.y)) latest.current(vector.current);
        }, 50);
        const reset = (): void => { onChange({ x: 0, y: 0 }); };
        window.addEventListener('blur', reset);
        document.addEventListener('visibilitychange', reset);
        return () => { clearInterval(timer); window.removeEventListener('blur', reset); document.removeEventListener('visibilitychange', reset); };
    }, [vector, onChange]);
    return onChange;
}
