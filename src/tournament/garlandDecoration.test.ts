import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { createGarland } from './garlandDecoration';

describe('decorated garland', () => {
    it('builds textured, thick evergreen foliage and ornaments within its collision envelope', () => {
        const { group, dispose } = createGarland(THREE, 10, .8, '#188846');
        const core = group.getObjectByName('textured-evergreen') as THREE.Mesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>;
        expect(core.material.map).toBeInstanceOf(THREE.DataTexture);
        expect(core.geometry.parameters.radiusTop).toBeGreaterThan(.2);
        const needles = group.getObjectByName('evergreen-needles') as THREE.InstancedMesh;
        expect(needles.count).toBeGreaterThan(400);
        expect(group.children.filter((child) => child.name === 'ornament').length).toBeGreaterThan(10);
        const bounds = new THREE.Box3().setFromObject(group);
        expect(bounds.min.y).toBeCloseTo(-5);
        expect(bounds.max.y).toBeCloseTo(5);
        expect(bounds.min.x).toBeGreaterThanOrEqual(-.4 - 1e-6);
        expect(bounds.max.x).toBeLessThanOrEqual(.4 + 1e-6);
        expect(bounds.min.z).toBeGreaterThanOrEqual(-.4 - 1e-6);
        expect(bounds.max.z).toBeLessThanOrEqual(.4 + 1e-6);
        expect(bounds.max.x - bounds.min.x).toBeGreaterThan(.7);
        const disposed = vi.spyOn(core.geometry, 'dispose'), textureDisposed = vi.spyOn(core.material.map!, 'dispose');
        dispose();
        expect(disposed).toHaveBeenCalledOnce();
        expect(textureDisposed).toHaveBeenCalledOnce();
    });
});
