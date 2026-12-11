import { useEffect, useRef, useState } from 'react';
import '../styles/virtual-joystick.css';

export interface JoystickVector { x: number; y: number }

export function joystickVector(x: number, y: number): JoystickVector {
    const length = Math.hypot(x, y);
    if (length < .08) return { x: 0, y: 0 };
    const divisor = Math.max(1, length);
    return { x: x / divisor, y: y / divisor };
}

export function VirtualJoystick({ label, disabled = false, onChange }: {
    label: string; disabled?: boolean; onChange: (value: JoystickVector) => void;
}): React.ReactNode {
    const [position, setPosition] = useState<JoystickVector>({ x: 0, y: 0 });
    const pointer = useRef<number | null>(null);
    const keys = useRef(new Set<string>());
    const value = useRef<JoystickVector>({ x: 0, y: 0 });
    const change = useRef(onChange);
    useEffect(() => { change.current = onChange; }, [onChange]);

    function update(next: JoystickVector): void {
        if (next.x === value.current.x && next.y === value.current.y) return;
        value.current = next;
        setPosition(next);
        change.current(next);
    }

    function reset(): void {
        pointer.current = null;
        keys.current.clear();
        update({ x: 0, y: 0 });
    }

    useEffect(() => {
        if (disabled && (pointer.current !== null || keys.current.size)) reset();
    }, [disabled]);
    useEffect(() => {
        const hidden = (): void => { if (document.hidden) reset(); };
        window.addEventListener('blur', reset);
        document.addEventListener('visibilitychange', hidden);
        return () => {
            window.removeEventListener('blur', reset);
            document.removeEventListener('visibilitychange', hidden);
        };
    }, []);
    useEffect(() => () => {
        if (value.current.x || value.current.y) change.current({ x: 0, y: 0 });
    }, []);

    function point(event: React.PointerEvent<HTMLDivElement>): void {
        const bounds = event.currentTarget.getBoundingClientRect();
        const radius = Math.min(bounds.width, bounds.height) / 2;
        if (!radius) return;
        update(joystickVector((event.clientX - bounds.left - bounds.width / 2) / radius,
            (event.clientY - bounds.top - bounds.height / 2) / radius));
    }

    function key(event: React.KeyboardEvent<HTMLDivElement>, down: boolean): void {
        const name = event.key.toLowerCase();
        if (!['arrowleft', 'arrowright', 'arrowup', 'arrowdown', 'a', 'd', 'w', 's'].includes(name) || disabled) return;
        event.preventDefault();
        if (down) keys.current.add(name); else keys.current.delete(name);
        update(joystickVector(
            Number(keys.current.has('arrowright') || keys.current.has('d')) - Number(keys.current.has('arrowleft') || keys.current.has('a')),
            Number(keys.current.has('arrowdown') || keys.current.has('s')) - Number(keys.current.has('arrowup') || keys.current.has('w'))
        ));
    }

    return <div className="virtual-joystick" role="group" aria-label={label} aria-disabled={disabled} tabIndex={disabled ? -1 : 0}
        onPointerDown={(event) => {
            if (disabled || pointer.current !== null || event.button !== 0) return;
            event.preventDefault();
            keys.current.clear();
            pointer.current = event.pointerId;
            event.currentTarget.setPointerCapture(event.pointerId);
            point(event);
        }}
        onPointerMove={(event) => { if (pointer.current === event.pointerId) { event.preventDefault(); point(event); } }}
        onPointerUp={(event) => { if (pointer.current === event.pointerId) reset(); }}
        onPointerCancel={(event) => { if (pointer.current === event.pointerId) reset(); }}
        onLostPointerCapture={(event) => { if (pointer.current === event.pointerId) reset(); }}
        onKeyDown={(event) => { key(event, true); }} onKeyUp={(event) => { key(event, false); }}
        onBlur={reset}>
        <span className="virtual-joystick-directions" aria-hidden="true">↑<br />← &nbsp; →<br />↓</span>
        <span className="virtual-joystick-knob" aria-hidden="true" style={{
            transform: `translate(-50%, -50%) translate(${position.x * 30}px, ${position.y * 30}px)`
        }} />
    </div>;
}

export default VirtualJoystick;
