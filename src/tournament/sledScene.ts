import type * as Three from 'three';
import { SLED_GIFTS, SLED_ICE, SLED_LENGTH, SLED_RAMPS, SLED_TREES, SLED_WIDTH, type SledState } from './sledSimulation';

const ground = (z: number): number => -z * .12;
const colors = [0xd52e42, 0x14825b, 0xf2b134, 0x397ec2, 0x9b59b6, 0xf278a2];

export function createSledScene(THREE: typeof Three, mount: HTMLElement, playerId: string): {
    update: (state: SledState, predicted?: boolean) => void; dispose: () => void;
} {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9bd5ed);
    scene.fog = new THREE.Fog(0x9bd5ed, 45, 115);
    const camera = new THREE.PerspectiveCamera(48, 1, .1, 200);
    const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
    mount.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x607a9c, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(-15, 30, -10); scene.add(sun);
    const material = (color: number): Three.MeshLambertMaterial => new THREE.MeshLambertMaterial({ color });
    const snow = material(0xeaf8ff), trunk = material(0x815233), pine = material(0x176449);
    const gold = material(0xf2b134), ice = material(0x74d7ee), ribbon = material(0xffe680);
    const palette = colors.map(material), riderMaterial = material(0xf5efe4);
    const mesh = (geometry: Three.BufferGeometry, mat: Three.Material, x: number, y: number, z: number): Three.Mesh => {
        const result = new THREE.Mesh(geometry, mat); result.position.set(-x, y, z); scene.add(result); return result;
    };
    const floor = mesh(new THREE.PlaneGeometry(SLED_WIDTH * 2 + 5, SLED_LENGTH + 10), snow, 0, ground(SLED_LENGTH / 2), SLED_LENGTH / 2);
    floor.rotation.x = -Math.PI / 2 + Math.atan(.12);
    const finishDark = material(0x173851), finishLight = material(0xffffff);
    const finishTile = new THREE.PlaneGeometry(2, 1);
    for (let x = -SLED_WIDTH; x < SLED_WIDTH; x += 2) {
        for (let row = 0; row < 2; row++) {
            const z = SLED_LENGTH - 1.5 + row;
            const tile = mesh(finishTile, ((x + SLED_WIDTH) / 2 + row) % 2 ? finishDark : finishLight, x + 1, ground(z) + .05, z);
            tile.rotation.x = -Math.PI / 2 + Math.atan(.12);
        }
    }
    const trunkGeometry = new THREE.CylinderGeometry(.3, .4, 2, 8), pineGeometry = new THREE.ConeGeometry(1.25, 3.6, 8);
    for (const tree of SLED_TREES) {
        mesh(trunkGeometry, trunk, tree.x, ground(tree.z) + 1, tree.z);
        mesh(pineGeometry, pine, tree.x, ground(tree.z) + 3, tree.z);
    }
    const iceGeometry = new THREE.CircleGeometry(1.6, 16);
    for (const patch of SLED_ICE) {
        const disc = mesh(iceGeometry, ice, patch.x, ground(patch.z) + .04, patch.z);
        disc.rotation.x = -Math.PI / 2 + Math.atan(.12);
    }
    const rampGeometry = new THREE.BoxGeometry(2.8, .45, 2.4);
    for (const ramp of SLED_RAMPS) {
        const block = mesh(rampGeometry, gold, ramp.x, ground(ramp.z) + .28, ramp.z);
        block.rotation.x = .27;
    }
    const giftGeometry = new THREE.BoxGeometry(.8, .8, .8), bandGeometry = new THREE.BoxGeometry(.18, .83, .83);
    const gifts = SLED_GIFTS.map((gift, i) => {
        const group = new THREE.Group();
        const box = new THREE.Mesh(giftGeometry, palette[i % palette.length]);
        const band = new THREE.Mesh(bandGeometry, ribbon);
        group.add(box, band);
        group.position.set(-gift.x, ground(gift.z) + gift.y, gift.z); scene.add(group);
        return group;
    });
    const sleds = new Map<string, Three.Group>();
    const bodyGeometry = new THREE.BoxGeometry(1.1, .35, 1.8), riderGeometry = new THREE.SphereGeometry(.48, 10, 6);
    const origins = new Map<string, Three.Vector3>();
    let disposed = false;
    let target: SledState | undefined, startedAt = 0, duration = 0, lastFrame = -Infinity;
    let frame: number | undefined;
    const schedule = (): void => {
        if (!disposed && !document.hidden && frame === undefined) frame = requestAnimationFrame(draw);
    };
    const draw = (now: number): void => {
        frame = undefined;
        if (disposed || document.hidden || !target) return;
        if (now - lastFrame < 1000 / 30) { schedule(); return; }
        lastFrame = now;
        const progress = duration ? Math.min(1, (now - startedAt) / duration) : 1;
        for (const id of target.order) {
            const sled = sleds.get(id)!, racer = target.racers[id]!, origin = origins.get(id)!;
            // The camera looks along +Z, so screen-right is world -X.
            sled.position.set(
                origin.x + (-racer.x - origin.x) * progress,
                origin.y + (ground(racer.z) + .35 + racer.y - origin.y) * progress,
                origin.z + (racer.z - origin.z) * progress
            );
            sled.rotation.y = racer.spin > 0 ? (target.time + now - startedAt) / 100 : 0;
        }
        const following = sleds.get(playerId) ?? sleds.get(target.order[0]!)!;
        camera.position.set(following.position.x * .6, ground(following.position.z) + 13, following.position.z - 18);
        camera.lookAt(following.position.x, ground(following.position.z + 5) + 1, following.position.z + 7);
        renderer.render(scene, camera);
        if (progress < 1) schedule();
    };
    const resize = (): void => {
        const width = Math.max(1, mount.clientWidth), height = Math.max(1, mount.clientHeight);
        // Bound GPU fill cost even on high-DPI phones and large desktop displays.
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(900_000 / (width * height))));
        camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height);
        schedule();
    };
    const observer = new ResizeObserver(resize); observer.observe(mount); resize();
    document.addEventListener('visibilitychange', schedule);
    return {
        update: (state, predicted = false) => {
            // Input packets change the round object without moving anything.
            if (disposed || (!predicted && state.time === target?.time && state.finished === target.finished)) return;
            duration = target && !predicted ? Math.max(50, Math.min(150, state.time - target.time)) : 0;
            target = state; startedAt = performance.now();
            for (const [i, id] of state.order.entries()) {
                let sled = sleds.get(id);
                if (!sled) {
                    sled = new THREE.Group();
                    const body = new THREE.Mesh(bodyGeometry, palette[i % palette.length]);
                    const rider = new THREE.Mesh(riderGeometry, riderMaterial);
                    rider.position.y = .65; sled.add(body, rider);
                    const canvas = document.createElement('canvas');
                    canvas.width = 128; canvas.height = 64;
                    const context = canvas.getContext('2d');
                    if (context) {
                        context.fillStyle = id === playerId ? '#f2b134' : '#173851';
                        context.beginPath(); context.roundRect(16, 5, 96, 54, 18); context.fill();
                        context.fillStyle = '#ffffff'; context.font = 'bold 38px sans-serif';
                        context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillText(String(i + 1), 64, 34);
                        const marker = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true }));
                        marker.position.y = 1.6; marker.scale.set(1.4, .7, 1); sled.add(marker);
                    }
                    const r = state.racers[id]!;
                    sled.position.set(-r.x, ground(r.z) + .35 + r.y, r.z);
                    scene.add(sled); sleds.set(id, sled);
                }
                origins.set(id, sled.position.clone());
            }
            gifts.forEach((gift, i) => { gift.visible = !state.collected.includes(i); });
            schedule();
        },
        dispose: () => {
            disposed = true; observer.disconnect();
            if (frame !== undefined) cancelAnimationFrame(frame);
            document.removeEventListener('visibilitychange', schedule);
            const geometries = new Set<Three.BufferGeometry>(), materials = new Set<Three.Material>();
            scene.traverse((object) => {
                if (object instanceof THREE.Mesh) {
                    const meshObject = object as Three.Mesh;
                    geometries.add(meshObject.geometry);
                    const meshMaterials = Array.isArray(meshObject.material) ? meshObject.material : [meshObject.material];
                    meshMaterials.forEach((item) => { materials.add(item); });
                }
                if (object instanceof THREE.Sprite) {
                    const sprite = object as Three.Sprite;
                    sprite.material.map?.dispose(); sprite.material.dispose();
                }
            });
            geometries.forEach((geometry) => { geometry.dispose(); });
            materials.forEach((item) => { item.dispose(); });
            renderer.dispose(); renderer.domElement.remove();
        }
    };
}
