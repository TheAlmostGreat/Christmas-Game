import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createSledScene } from './sledScene';
import { createSledRound, sledState } from './sledSimulation';

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function setup(width = 1920, height = 1080) {
    let time = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => time);
    const callbacks = new Map<number, FrameRequestCallback>();
    let nextFrame = 0;
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callbacks.set(++nextFrame, callback); return nextFrame; });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => { callbacks.delete(id); });
    const document = Object.assign(new EventTarget(), {
        hidden: false, createElement: () => ({ getContext: () => null })
    });
    vi.stubGlobal('document', document);
    vi.stubGlobal('window', { devicePixelRatio: 3 });
    const disconnect = vi.fn();
    vi.stubGlobal('ResizeObserver', class {
        observe = vi.fn();
        disconnect = disconnect;
    });
    const renderer = {
        domElement: { remove: vi.fn() },
        setPixelRatio: vi.fn(), setSize: vi.fn(), render: vi.fn(), dispose: vi.fn()
    };
    const graphics = { ...THREE, WebGLRenderer: class {
        domElement = renderer.domElement;
        setPixelRatio = renderer.setPixelRatio;
        setSize = renderer.setSize;
        render = renderer.render;
        dispose = renderer.dispose;
    } } as unknown as typeof THREE;
    const mount = { clientWidth: width, clientHeight: height, appendChild: vi.fn() } as unknown as HTMLElement;
    const scene = createSledScene(graphics, mount, 'a');
    const flush = (now: number): void => {
        time = now;
        const pending = [...callbacks.values()]; callbacks.clear();
        pending.forEach((callback) => { callback(now); });
    };
    return { scene, renderer, callbacks, document, disconnect, flush, setTime: (now: number) => { time = now; } };
}

describe('sled rendering', () => {
    it.each([[1920, 1080], [390, 520]])('bounds high-DPI rendering at %i × %i and skips input-only packets', (width, height) => {
        const { scene, renderer, callbacks, flush } = setup(width, height);
        const ratio = renderer.setPixelRatio.mock.calls[0]![0] as number;
        expect(width * height * ratio ** 2).toBeLessThanOrEqual(900_001);
        expect(ratio).toBeLessThanOrEqual(1.5);
        const data = sledState(createSledRound(['a', 'b']));
        scene.update(data); flush(0);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        for (let i = 0; i < 30; i++) scene.update({ ...data, inputs: { ...data.inputs } });
        expect(callbacks.size).toBe(0);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        scene.dispose();
    });

    it('interpolates host motion, renders at most 30 FPS and maps right to screen-right', () => {
        const { scene, renderer, flush, setTime } = setup();
        const data = sledState(createSledRound(['a', 'b']));
        data.racers['a']!.x = 0;
        scene.update(data); flush(0);
        const [world, camera] = renderer.render.mock.calls[0]! as [THREE.Scene, THREE.PerspectiveCamera];
        const sled = world.children.find((child) => child instanceof THREE.Group && child.children[0] instanceof THREE.Mesh
            && child.children[0].geometry instanceof THREE.BoxGeometry && child.children[0].geometry.parameters.width === 1.1)!;
        const next = structuredClone(data); next.time += 100; next.racers['a']!.x = 2; next.racers['a']!.z = 4;
        setTime(100); scene.update(next); flush(100); flush(110);
        expect(renderer.render).toHaveBeenCalledTimes(2);
        flush(150);
        expect(sled.position.x).toBeCloseTo(-1);
        expect(sled.position.z).toBeCloseTo(2);
        flush(200);
        expect(sled.position.z).toBe(4);
        camera.updateMatrixWorld();
        expect(sled.position.clone().project(camera).x).toBeGreaterThan(0);
        scene.dispose();
    });

    it('suspends hidden rendering, resumes on visibility and cleans up shared resources once', () => {
        const { scene, renderer, document, callbacks, disconnect, flush } = setup();
        const data = sledState(createSledRound(['a', 'b']));
        scene.update(data); flush(0);
        const world = renderer.render.mock.calls[0]![0] as THREE.Scene;
        const geometries = new Set<THREE.BufferGeometry>();
        world.traverse((object) => { if (object instanceof THREE.Mesh && object.geometry instanceof THREE.BufferGeometry) geometries.add(object.geometry as THREE.BufferGeometry); });
        const disposals = [...geometries].map((geometry) => vi.spyOn(geometry, 'dispose'));
        document.hidden = true;
        const next = structuredClone(data); next.time += 100;
        scene.update(next); flush(100);
        expect(renderer.render).toHaveBeenCalledTimes(1);
        document.hidden = false; document.dispatchEvent(new Event('visibilitychange')); flush(200);
        expect(renderer.render).toHaveBeenCalledTimes(2);
        scene.update({ ...next, time: next.time + 100 });
        expect(callbacks.size).toBe(1);
        scene.dispose();
        expect(callbacks.size).toBe(0);
        expect(disconnect).toHaveBeenCalledOnce();
        expect(renderer.dispose).toHaveBeenCalledOnce();
        expect(renderer.domElement.remove).toHaveBeenCalledOnce();
        for (const disposal of disposals) expect(disposal).toHaveBeenCalledOnce();
    });
});
