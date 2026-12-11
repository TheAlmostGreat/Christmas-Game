import { Children, isValidElement, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactElement, type ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { garlandGauntlet } from './garlandGauntlet';
import type { PlayerGameProps, Round } from './types';

vi.mock('./PartyArena', () => ({ PartyArena: () => null }));
vi.mock('react', async (importOriginal) => ({
    ...await importOriginal<typeof import('react')>(),
    useState: (initial: unknown) => [typeof initial === 'function' ? (initial as () => unknown)() : initial, vi.fn()],
    useCallback: (callback: unknown) => callback,
    useRef: (initial: unknown) => ({ current: initial }),
    useEffect: vi.fn()
}));

interface ElementProps {
    className?: string;
    children?: ReactNode;
    disabled?: boolean;
    onPointerDownCapture?: (event: PointerEvent) => void;
    onPointerDown?: (event: PointerEvent) => void;
    onKeyDown?: (event: KeyboardEvent) => void;
    onClick?: (event: MouseEvent) => void;
}
const elements = (node: ReactNode): ReactElement<ElementProps>[] => {
    const found: ReactElement<ElementProps>[] = [];
    Children.forEach(node, (child) => {
        if (isValidElement<ElementProps>(child)) found.push(child, ...elements(child.props.children));
    });
    return found;
};
const controls = (round: Round, send = vi.fn(), hostClockOffset = 0, playerId = 'one'): {
    arena: ElementProps; play: ElementProps; button: ElementProps | undefined; send: typeof send;
} => {
    const render = garlandGauntlet.PlayerView as (props: PlayerGameProps) => ReactElement;
    const nodes = elements(render({ round, playerId, send, hostClockOffset }));
    return {
        arena: nodes.find((node) => node.props.className === 'gauntlet-arena')!.props,
        play: nodes.find((node) => node.props.className === 'gauntlet-play')!.props,
        button: nodes.find((node) => node.type === 'button')?.props, send
    };
};
const pointer = (overrides = {}): PointerEvent => ({
    isPrimary: true, button: 0, pointerType: 'touch', preventDefault: vi.fn(), ...overrides
}) as unknown as PointerEvent;
const key = (value: string, overrides = {}): KeyboardEvent => ({
    key: value, repeat: false, preventDefault: vi.fn(), ...overrides
}) as unknown as KeyboardEvent;

describe('Garland jumping-only input', () => {
    let round: Round;
    beforeEach(() => {
        vi.useFakeTimers(); vi.setSystemTime(10_000);
        round = garlandGauntlet.createRound(['one', 'two']);
    });
    afterEach(() => { vi.useRealTimers(); });

    it('jumps on primary touch press without WebGL, pointer release or drag recognition', () => {
        const view = controls(round);
        view.arena.onPointerDownCapture!(pointer());
        expect(view.send).not.toHaveBeenCalled();
        // Keep the original render: event-time checks must not depend on the 30ms UI timer.
        vi.setSystemTime(20_000);
        view.arena.onPointerDownCapture!(pointer({ isPrimary: false }));
        view.arena.onPointerDownCapture!(pointer({ button: 2 }));
        expect(view.send).not.toHaveBeenCalled();
        const preventDefault = vi.fn(), press = pointer({ preventDefault });
        view.arena.onPointerDownCapture!(press);
        expect(preventDefault).toHaveBeenCalledOnce();
        expect(view.send).toHaveBeenCalledExactlyOnceWith({ jump: true });
        view.arena.onPointerDownCapture!(pointer());
        view.button!.onClick!({ detail: 0 } as MouseEvent);
        expect(view.send).toHaveBeenCalledOnce();
        vi.setSystemTime(21_100);
        view.arena.onPointerDownCapture!(pointer());
        expect(view.send).toHaveBeenCalledTimes(2);
    });

    it('shows a large-button input throughout countdown/recovery and never jumps again on pointer release click', () => {
        expect(controls(round).button!.disabled).toBe(true);
        vi.setSystemTime(20_000);
        const view = controls(round);
        expect(view.button!.disabled).toBe(false);
        view.button!.onPointerDown!(pointer());
        const jumped = garlandGauntlet.play(round, 'one', { jump: true })!.round;
        const recovering = controls(jumped);
        expect(recovering.button!.disabled).toBe(true);
        recovering.arena.onPointerDownCapture!(pointer());
        expect(recovering.send).not.toHaveBeenCalled();
        vi.setSystemTime(21_500);
        view.button!.onClick!({ detail: 1 } as MouseEvent);
        expect(view.send).toHaveBeenCalledOnce();
        view.button!.onClick!({ detail: 0 } as MouseEvent);
        expect(view.send).toHaveBeenCalledTimes(2);
    });

    it.each([' ', 'ArrowUp', 'w', 'W'])('allows %j to jump but ignores repeat, modifiers and horizontal keys', (value) => {
        vi.setSystemTime(20_000);
        const view = controls(round);
        for (const event of [key(value, { repeat: true }), key(value, { ctrlKey: true }), key('ArrowLeft'), key('ArrowRight'), key('a'), key('d')]) {
            view.play.onKeyDown!(event);
        }
        expect(view.send).not.toHaveBeenCalled();
        const preventDefault = vi.fn(), press = key(value, { preventDefault });
        view.play.onKeyDown!(press);
        expect(preventDefault).toHaveBeenCalledOnce();
        expect(view.send).toHaveBeenCalledExactlyOnceWith({ jump: true });
    });

    it('uses host time and removes controls from eliminated players and finished rounds', () => {
        vi.setSystemTime(30_000);
        const view = controls(round, vi.fn(), 10_000);
        view.arena.onPointerDownCapture!(pointer());
        expect(view.send).toHaveBeenCalledExactlyOnceWith({ jump: true });
        for (const data of [
            { ...round.data as object, alive: ['two'] },
            { ...round.data as object, finished: true, winners: ['two'] }
        ]) {
            const inactive = controls({ ...round, data });
            expect(inactive.button).toBeUndefined();
            inactive.arena.onPointerDownCapture!(pointer());
            inactive.play.onKeyDown!(key(' '));
            expect(inactive.send).not.toHaveBeenCalled();
        }
    });
});
