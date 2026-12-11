import { penguinPosition, RUSH_EDGE, type Penguin } from './penguinRushSimulation';
import { addAvatarFigure } from './avatarFigure';
import type { AvatarId } from './avatars';

type Three = typeof import('three');

export interface PenguinWave {
    penguins: readonly Penguin[];
    hostClockOffset: number;
    stopAt: number;
}

export function createRushAvatarFigure(THREE: Three, geometry: import('three').BufferGeometry,
    material: (color: string) => import('three').Material, avatarId: AvatarId | null, fallback: string): {
        group: import('three').Group; dispose: () => void;
    } {
    const blocks = new Map<string, [number, number, number, number, number, number][]>();
    addAvatarFigure((color, x, y, z, width, height, depth) => {
        const parts = blocks.get(color) ?? [];
        parts.push([x, y, z, width, height, depth]);
        blocks.set(color, parts);
    }, avatarId, 'person', fallback);
    const group = new THREE.Group(), part = new THREE.Object3D();
    const meshes: import('three').InstancedMesh[] = [];
    for (const [color, parts] of blocks) {
        const mesh = new THREE.InstancedMesh(geometry, material(color), parts.length);
        mesh.frustumCulled = false;
        parts.forEach(([x, y, z, width, height, depth], index) => {
            part.position.set(x, y, z); part.scale.set(width, height, depth); part.updateMatrix();
            mesh.setMatrixAt(index, part.matrix);
        });
        mesh.instanceMatrix.needsUpdate = true;
        group.add(mesh); meshes.push(mesh);
    }
    return { group, dispose: () => { for (const mesh of meshes) mesh.dispose(); } };
}

/** Six shared instanced meshes replace nine draw calls for every visible penguin. */
export function createPenguinRushScene(THREE: Three, geometry: import('three').BufferGeometry, capacity: number): {
    group: import('three').Group;
    update: (wave: PenguinWave, now: number, reducedMotion: boolean, hostTime?: number) => void;
    dispose: () => void;
} {
    const group = new THREE.Group();
    const materials = ['#ffffff', '#f4f7fb', '#1a1423', '#f2b134'].map((color) =>
        new THREE.MeshStandardMaterial({ color, roughness: .75, flatShading: true }));
    const make = (material: number, count: number): import('three').InstancedMesh => {
        const mesh = new THREE.InstancedMesh(geometry, materials[material], capacity * count);
        mesh.count = 0;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        group.add(mesh);
        return mesh;
    };
    const body = make(0, 1), belly = make(1, 1), eyes = make(2, 2), beak = make(3, 1), feet = make(3, 2), wings = make(0, 2);
    const meshes = [body, belly, eyes, beak, feet, wings];
    const root = new THREE.Object3D(), part = new THREE.Object3D(), transform = new THREE.Matrix4();
    const normal = new THREE.Color('#203c75'), giant = new THREE.Color('#12355a');
    const write = (mesh: import('three').InstancedMesh, index: number, x: number, y: number, z: number, w: number, h: number, d: number): void => {
        part.position.set(x, y, z); part.scale.set(w, h, d); part.updateMatrix();
        mesh.setMatrixAt(index, transform.multiplyMatrices(root.matrix, part.matrix));
    };
    return {
        group,
        update: (wave, now, reducedMotion, hostTime = now - wave.hostClockOffset) => {
            let count = 0;
            const time = Math.min(hostTime, wave.stopAt);
            for (const penguin of wave.penguins) {
                const position = penguinPosition(penguin, time);
                if (!position) continue;
                const size = penguin.giant ? 2 : 1;
                const bounce = reducedMotion ? 0 : .05 * (1 + Math.sin((time - penguin.spawnAt) / 120));
                const stride = reducedMotion ? 0 : Math.sin(now / 100 + position.x) * .16;
                root.position.set(position.x, bounce - Math.max(0, position.x - RUSH_EDGE) * .4, position.z);
                root.rotation.y = Math.PI / 2; root.scale.setScalar(size); root.updateMatrix();
                write(body, count, 0, .65, 0, .7, 1, .65);
                write(belly, count, 0, .55, .34, .44, .6, .08);
                write(eyes, count * 2, -.15, 1, .35, .09, .09, .06);
                write(eyes, count * 2 + 1, .15, 1, .35, .09, .09, .06);
                write(beak, count, 0, .86, .4, .18, .12, .18);
                write(feet, count * 2, -.22, .1, .14 + stride, .24, .15, .45);
                write(feet, count * 2 + 1, .22, .1, .14 - stride, .24, .15, .45);
                write(wings, count * 2, -.46, .65, 0, .2, .6, .24);
                write(wings, count * 2 + 1, .46, .65, 0, .2, .6, .24);
                const color = penguin.giant ? giant : normal;
                body.setColorAt(count, color); wings.setColorAt(count * 2, color); wings.setColorAt(count * 2 + 1, color);
                count++;
            }
            body.count = belly.count = beak.count = count;
            eyes.count = feet.count = wings.count = count * 2;
            for (const mesh of meshes) {
                mesh.instanceMatrix.clearUpdateRanges();
                mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16);
                mesh.instanceMatrix.needsUpdate = true;
            }
            if (body.instanceColor && wings.instanceColor) {
                body.instanceColor.clearUpdateRanges(); body.instanceColor.addUpdateRange(0, count * 3); body.instanceColor.needsUpdate = true;
                wings.instanceColor.clearUpdateRanges(); wings.instanceColor.addUpdateRange(0, count * 6); wings.instanceColor.needsUpdate = true;
            }
        },
        dispose: () => {
            for (const mesh of meshes) mesh.dispose();
            for (const material of materials) material.dispose();
        }
    };
}
