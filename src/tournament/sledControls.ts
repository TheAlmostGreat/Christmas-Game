export interface SledSteering { x: number; z: number }
export const sledKeys: Record<string, SledSteering> = {
    arrowleft: { x: -1, z: 0 }, a: { x: -1, z: 0 },
    arrowright: { x: 1, z: 0 }, d: { x: 1, z: 0 },
    arrowup: { x: 0, z: 1 }, w: { x: 0, z: 1 },
    arrowdown: { x: 0, z: -1 }, s: { x: 0, z: -1 }
};

export function sledJoystick(x: number, y: number): SledSteering {
    const length = Math.hypot(x, y);
    if (length <= .15) return { x: 0, z: 0 };
    const scale = Math.min(1, (length - .15) / .85) / length;
    return { x: x * scale, z: -y * scale };
}

/** Releasing one finger/key must not cancel another held input. */
export class SledControls {
    private sources = new Map<string, SledSteering>();
    set(source: string, value: SledSteering): void { this.sources.set(source, value); }
    release(source: string): void { this.sources.delete(source); }
    reset(): void { this.sources.clear(); }
    sample(): SledSteering {
        let x = 0, z = 0;
        for (const value of this.sources.values()) { x += value.x; z += value.z; }
        x = Math.max(-1, Math.min(1, x)); z = Math.max(-1, Math.min(1, z));
        const length = Math.max(1, Math.hypot(x, z));
        return { x: x / length, z: z / length };
    }

}

export function listenForSledKeys(controls: SledControls, changed: () => void): () => void {
    const reset = (): void => { controls.reset(); changed(); };
    const handle = (event: KeyboardEvent, down: boolean): void => {
        const key = event.key.toLowerCase(), value = sledKeys[key];
        if (!value) return;
        const editing = event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName));
        if (down && (editing || event.repeat || event.defaultPrevented)) return;
        event.preventDefault();
        if (down) controls.set(`key:${key}`, value); else controls.release(`key:${key}`);
        changed();
    };
    const down = (event: KeyboardEvent): void => { handle(event, true); };
    const up = (event: KeyboardEvent): void => { handle(event, false); };
    window.addEventListener('keydown', down); window.addEventListener('keyup', up);
    window.addEventListener('blur', reset); document.addEventListener('visibilitychange', reset);
    return () => {
        window.removeEventListener('keydown', down); window.removeEventListener('keyup', up);
        window.removeEventListener('blur', reset); document.removeEventListener('visibilitychange', reset);
        reset();
    };
}
