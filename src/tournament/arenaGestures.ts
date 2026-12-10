type ArenaPointer = Pick<PointerEvent, 'pointerId' | 'clientX' | 'clientY' | 'button' | 'isPrimary'>;

export function createArenaGestures(controls: {
    canTap: () => boolean;
    tap: () => void;
    move: (event: ArenaPointer) => void;
    stop: () => void;
    tapOnPointerDown?: boolean;
}): {
    down: (event: ArenaPointer) => boolean;
    move: (event: ArenaPointer) => void;
    up: (event: ArenaPointer) => void;
    cancel: (event: ArenaPointer) => void;
} {
    let active: { start: ArenaPointer; tapEnabled: boolean; dragged: boolean; tapped: boolean } | undefined;
    const distance = (event: ArenaPointer): number => active ? Math.hypot(event.clientX - active.start.clientX, event.clientY - active.start.clientY) : 0;
    return {
        down: (event) => {
            if (active || !event.isPrimary || event.button !== 0) return false;
            active = { start: event, tapEnabled: controls.canTap(), dragged: false, tapped: false };
            if (active.tapEnabled) {
                controls.stop();
                if (controls.tapOnPointerDown && controls.canTap()) { controls.tap(); active.tapped = true; }
            }
            else controls.move(event);
            return true;
        },
        move: (event) => {
            if (active?.start.pointerId !== event.pointerId) return;
            if (distance(event) > 8) active.dragged = true;
            if (!active.tapEnabled || active.dragged) controls.move(event);
        },
        up: (event) => {
            if (active?.start.pointerId !== event.pointerId) return;
            const tap = !active.tapped && active.tapEnabled && !active.dragged && distance(event) <= 8 && controls.canTap();
            if (active.tapEnabled) controls.stop();
            active = undefined;
            if (tap) controls.tap();
        },
        cancel: (event) => {
            if (active?.start.pointerId !== event.pointerId) return;
            if (active.tapEnabled) controls.stop();
            active = undefined;
        }
    };
}
