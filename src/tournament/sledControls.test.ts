import { afterEach, describe, expect, it, vi } from 'vitest';
import { listenForSledKeys, SledControls, sledJoystick, sledKeys } from './sledControls';
import { createSledRound, sledState, stepSled } from './sledSimulation';

afterEach(() => { vi.unstubAllGlobals(); });

describe('sled steering', () => {
    it('sends keyboard presses/releases immediately and clears all sources on blur, hide and cleanup', () => {
        const window = new EventTarget(), document = new EventTarget();
        vi.stubGlobal('window', window); vi.stubGlobal('document', document);
        vi.stubGlobal('HTMLElement', class { tagName = 'DIV'; isContentEditable = false; });
        const controls = new SledControls(), changed = vi.fn();
        const stop = listenForSledKeys(controls, changed);
        const key = (type: string, value: string, prevented = false): void => {
            const event = Object.assign(new Event(type, { cancelable: true }), { key: value, repeat: false });
            if (prevented) event.preventDefault();
            window.dispatchEvent(event);
        };
        key('keydown', 'w');
        expect(changed).toHaveBeenCalledOnce();
        expect(controls.sample()).toEqual({ x: 0, z: 1 });
        key('keyup', 'w');
        expect(changed).toHaveBeenCalledTimes(2);
        expect(controls.sample()).toEqual({ x: 0, z: 0 });
        key('keydown', 'ArrowUp', true);
        expect(controls.sample()).toEqual({ x: 0, z: 0 });
        for (const [target, event] of [[window, 'blur'], [document, 'visibilitychange']] as const) {
            key('keydown', 'd'); controls.set('joystick', sledJoystick(0, -1));
            target.dispatchEvent(new Event(event));
            expect(controls.sample()).toEqual({ x: 0, z: 0 });
        }
        key('keydown', 'w'); stop();
        expect(controls.sample()).toEqual({ x: 0, z: 0 });
        const calls = changed.mock.calls.length;
        key('keydown', 'w');
        expect(changed).toHaveBeenCalledTimes(calls);
    });

    it('maps joystick forward downhill, back to braking, and has a neutral dead zone', () => {
        expect(sledJoystick(0, -1)).toEqual({ x: 0, z: 1 });
        expect(sledJoystick(0, 1)).toEqual({ x: 0, z: -1 });
        expect(sledJoystick(.1, -.1)).toEqual({ x: 0, z: 0 });
        expect(sledJoystick(1, 0)).toEqual({ x: 1, z: -0 });
        const diagonal = sledJoystick(1, -1);
        expect(Math.hypot(diagonal.x, diagonal.z)).toBeCloseTo(1);
        expect(sledJoystick(0, -.5).z).toBeGreaterThan(0);
        expect(sledJoystick(0, -.5).z).toBeLessThan(1);
    });

    it('combines keyboard and joystick sources and releases only the intended source', () => {
        const controls = new SledControls();
        controls.set('key:w', sledKeys['w']!);
        controls.set('stick', sledJoystick(1, 0));
        expect(controls.sample().x).toBeCloseTo(Math.SQRT1_2);
        expect(controls.sample().z).toBeCloseTo(Math.SQRT1_2);
        controls.release('stick');
        expect(controls.sample()).toEqual({ x: 0, z: 1 });
        controls.set('key:arrowup', sledKeys['arrowup']!);
        controls.release('key:w');
        expect(controls.sample()).toEqual({ x: 0, z: 1 });
        controls.reset();
        expect(controls.sample()).toEqual({ x: 0, z: 0 });
    });

    it.each(['keyboard', 'joystick'])('%s speeds up, steers, then slows to the baseline', (source) => {
        const data = sledState(createSledRound(['a', 'b']));
        data.time = data.startsAt;
        const racer = data.racers['a']!, input = data.inputs['a']!;
        const start = { ...racer };
        const apply = (key: string, stick: { x: number; z: number }): void => {
            Object.assign(input, source === 'keyboard' ? sledKeys[key] : stick, { updatedAt: data.time });
        };
        apply('w', sledJoystick(0, -1));
        for (let i = 0; i < 10; i++) stepSled(data);
        expect(racer.z).toBeGreaterThan(start.z);
        apply('d', sledJoystick(1, 0)); stepSled(data);
        expect(racer.x).toBeGreaterThan(start.x);
        apply('a', sledJoystick(-1, 0)); stepSled(data);
        expect(racer.x).toBeCloseTo(start.x);
        apply('s', sledJoystick(0, 1));
        for (let i = 0; i < 10; i++) stepSled(data);
        expect(racer.speed).toBe(2);
        const z = racer.z;
        for (let i = 0; i < 4; i++) stepSled(data);
        expect(racer.z).toBeGreaterThan(z);
    });
});
