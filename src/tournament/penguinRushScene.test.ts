import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { createPenguinRushScene, createRushAvatarFigure } from './penguinRushScene';
import { addAvatarFigure } from './avatarFigure';
import { PenguinRushClock, PenguinRushResolution, penguinRushPixelRatio } from './penguinRushPerformance';
import type { Penguin } from './penguinRushSimulation';

describe('penguin rush rendering', () => {
    it('batches avatar blocks by color without changing their transforms and disposes instance buffers', () => {
        const geometry = new THREE.BoxGeometry(1, 1, 1);
        const materials = new Map<string, THREE.MeshBasicMaterial>();
        const getMaterial = (color: string): THREE.MeshBasicMaterial => {
            let material = materials.get(color);
            if (!material) { material = new THREE.MeshBasicMaterial({ color }); materials.set(color, material); }
            return material;
        };
        const figure = createRushAvatarFigure(THREE, geometry, getMaterial, 'harry', '#447d92');
        const expected = new Map<string, number[][]>();
        addAvatarFigure((color, x, y, z, w, h, d) => {
            const parts = expected.get(color) ?? [];
            parts.push([x, y, z, w, h, d]); expected.set(color, parts);
        }, 'harry', 'person', '#447d92');
        let disposed = 0;
        for (const [color, parts] of expected) {
            const mesh = figure.group.children.find((child) => (child as THREE.InstancedMesh).material === materials.get(color)) as THREE.InstancedMesh;
            expect(mesh.count).toBe(parts.length);
            mesh.addEventListener('dispose', () => { disposed++; });
            parts.forEach((values, index) => {
                const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
                mesh.getMatrixAt(index, matrix); matrix.decompose(position, rotation, scale);
                [...position.toArray(), ...scale.toArray()].forEach((value, i) => { expect(value).toBeCloseTo(values[i]!); });
            });
        }
        expect(figure.group.children.length).toBeLessThan([...expected.values()].flat().length);
        figure.dispose();
        expect(disposed).toBe(figure.group.children.length);
        geometry.dispose(); for (const material of materials.values()) material.dispose();
    });

    it('batches regular and giant penguins into six animated meshes and freezes at the round end', () => {
        const geometry = new THREE.BoxGeometry(1, 1, 1);
        const scene = createPenguinRushScene(THREE, geometry, 2);
        const penguins: Penguin[] = [
            { id: 0, spawnAt: 10_000, z: 0, speed: 3, giant: false },
            { id: 1, spawnAt: 10_000, z: 1, speed: 3, giant: true }
        ];
        const wave = { penguins, hostClockOffset: 500, stopAt: 14_000 };
        const body = scene.group.children[0] as THREE.InstancedMesh;
        const eyes = scene.group.children[2] as THREE.InstancedMesh;
        const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), rotation = new THREE.Quaternion(), scale = new THREE.Vector3();
        expect(scene.group.children).toHaveLength(6);
        scene.update(wave, 13_500, true);
        expect(body.count).toBe(2);
        expect(eyes.count).toBe(4);
        body.getMatrixAt(0, matrix); matrix.decompose(position, rotation, scale);
        expect(position.x).toBeCloseTo(0);
        expect(scale.y).toBeCloseTo(1);
        body.getMatrixAt(1, matrix); matrix.decompose(position, rotation, scale);
        expect(scale.y).toBeCloseTo(2);
        scene.update(wave, 15_500, true);
        body.getMatrixAt(0, matrix); matrix.decompose(position, rotation, scale);
        expect(position.x).toBeCloseTo(3);
        scene.update(wave, 18_500, true);
        body.getMatrixAt(0, matrix); matrix.decompose(position, rotation, scale);
        expect(position.x).toBeCloseTo(3);
        scene.update({ ...wave, stopAt: 100_000 }, 30_000, true);
        expect(body.count).toBe(0);
        scene.dispose(); geometry.dispose();
    });

    it('reduces resolution after sustained slow frames and restores it only after sustained recovery', () => {
        const budget = new PenguinRushResolution();
        let time = 0;
        expect(budget.sample(time, true)).toBeUndefined();
        const frames = (count: number, interval: number): (number | undefined)[] => Array.from({ length: count }, () => {
            time += interval;
            return budget.sample(time, true);
        });
        expect(frames(180, 1000 / 30).every((sample) => sample === undefined)).toBe(true);
        expect(frames(60, 40).at(-1)).toBe(.75);
        expect(frames(60, 40).at(-1)).toBeUndefined();
        expect(frames(180, 16).at(-1)).toBe(1);
        expect(frames(60, 16).at(-1)).toBeUndefined();
        expect(budget.sample(time + 500, false)).toBeUndefined();
        time += 1_000;
        expect(budget.sample(time, true)).toBeUndefined();
        expect(frames(59, 40).at(-1)).toBeUndefined();
        expect(frames(1, 40).at(-1)).toBe(.75);
    });

    it('preserves device detail without rendering below CSS pixel resolution', () => {
        expect(penguinRushPixelRatio(3, 1)).toBe(2);
        expect(penguinRushPixelRatio(2, .75)).toBe(1.5);
        expect(penguinRushPixelRatio(1, .75)).toBe(1);
    });

    it('smooths host clock jitter without reversing traffic and resynchronizes after a long pause', () => {
        const clock = new PenguinRushClock();
        expect(clock.sample(1_000, 100)).toBe(900);
        const first = clock.sample(1_016, 300);
        expect(first).toBeCloseTo(914.4);
        const second = clock.sample(1_032, 0);
        expect(second).toBeCloseTo(932);
        expect(second).toBeGreaterThan(first);
        expect(clock.sample(4_000, 250)).toBe(3_750);
    });
});
