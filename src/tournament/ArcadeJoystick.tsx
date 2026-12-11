/**
 * Render <ArcadeJoystick onChange={setVector} /> and consume each vector immediately,
 * or pass useArcadeJoystick().onChange and read its vector ref in a game loop.
 * X is right-positive and Y is down-positive (up is negative).
 */
import { useCallback, useRef } from 'react';
import type { RefObject } from 'react';
import '../styles/arcade-joystick.css';

export interface JoystickVector { x: number; y: number }
export interface ArcadeJoystickProps {
    onChange: (vector: JoystickVector) => void;
    className?: string;
    label?: string;
}

/** Normalize a displacement to a unit circle, with a radial deadzone. */
export function joystickVector(dx: number, dy: number, radius: number, deadzone = .12): JoystickVector {
    if (radius <= 0) return { x: 0, y: 0 };
    const distance = Math.hypot(dx, dy);
    if (distance <= radius * deadzone) return { x: 0, y: 0 };
    const scale = Math.min(distance / radius, 1) / distance;
    return { x: dx * scale, y: dy * scale };
}

export function useArcadeJoystick(): { vector: RefObject<JoystickVector>; onChange: (vector: JoystickVector) => void } {
    const vector = useRef<JoystickVector>({ x: 0, y: 0 });
    const onChange = useCallback((next: JoystickVector) => { vector.current = next; }, []);
    return { vector, onChange };
}

export function ArcadeJoystick({ onChange, className = '', label = 'Movement joystick' }: ArcadeJoystickProps): React.ReactNode {
    const activePointer = useRef<number | null>(null);
    const knob = useRef<HTMLSpanElement>(null);
    const update = (event: React.PointerEvent<HTMLDivElement>): void => {
        const rect = event.currentTarget.getBoundingClientRect();
        const radius = Math.min(rect.width, rect.height) * .34;
        const vector = joystickVector(event.clientX - (rect.left + rect.width / 2), event.clientY - (rect.top + rect.height / 2), radius);
        if (knob.current) knob.current.style.transform = `translate(${vector.x * radius}px, ${vector.y * radius}px)`;
        onChange(vector);
    };
    const release = (event: React.PointerEvent<HTMLDivElement>): void => {
        if (activePointer.current !== event.pointerId) return;
        activePointer.current = null;
        if (knob.current) knob.current.style.transform = '';
        onChange({ x: 0, y: 0 });
    };
    return <div className={`arcade-joystick ${className}`} role="group" aria-label={label}>
        <div className="arcade-joystick__bezel"
            onPointerDown={(event) => {
                if (activePointer.current !== null || (event.pointerType === 'mouse' && event.button !== 0)) return;
                event.preventDefault();
                activePointer.current = event.pointerId;
                event.currentTarget.setPointerCapture(event.pointerId);
                update(event);
            }}
            onPointerMove={(event) => { if (activePointer.current === event.pointerId) update(event); }}
            onPointerUp={release} onPointerCancel={release} onLostPointerCapture={release}>
            <span className="arcade-joystick__stick" ref={knob}><span className="arcade-joystick__shaft" /><span className="arcade-joystick__ball" /></span>
        </div>
    </div>;
}
