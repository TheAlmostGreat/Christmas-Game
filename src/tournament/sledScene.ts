import type * as Three from 'three';
import { SLED_GIFTS, SLED_ICE, SLED_LENGTH, SLED_RAMPS, SLED_TREES, SLED_WIDTH, type SledState } from './sledSimulation';

const ground = (z: number): number => -z * .12;
const colors = [0xd52e42, 0x14825b, 0xf2b134, 0x397ec2, 0x9b59b6, 0xf278a2];

export function createSledScene(THREE: typeof Three, mount: HTMLElement, playerId: string): {
    update: (state: SledState, elapsed?: number) => void; dispose: () => void;
} {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0x9bd5ed);
    scene.fog = new THREE.Fog(0x9bd5ed, 45, 115);
    const camera = new THREE.PerspectiveCamera(48, 1, .1, 200);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    mount.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xffffff, 0x607a9c, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2);
    sun.position.set(-15, 30, -10); scene.add(sun);
    const material = (color: number): Three.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness: .8 });
    const snow = material(0xeaf8ff), trunk = material(0x815233), pine = material(0x176449);
    const gold = material(0xf2b134), ice = material(0x74d7ee), ribbon = material(0xffe680);
    const mesh = (geometry: Three.BufferGeometry, mat: Three.Material, x: number, y: number, z: number): Three.Mesh => {
        const result = new THREE.Mesh(geometry, mat); result.position.set(x, y, z); scene.add(result); return result;
    };
    const floor = mesh(new THREE.PlaneGeometry(SLED_WIDTH * 2 + 5, SLED_LENGTH + 10), snow, 0, ground(SLED_LENGTH / 2), SLED_LENGTH / 2);
    floor.rotation.x = -Math.PI / 2 + Math.atan(.12);
    for (const tree of SLED_TREES) {
        mesh(new THREE.CylinderGeometry(.3, .4, 2, 8), trunk, tree.x, ground(tree.z) + 1, tree.z);
        mesh(new THREE.ConeGeometry(1.25, 3.6, 8), pine, tree.x, ground(tree.z) + 3, tree.z);
    }
    for (const patch of SLED_ICE) {
        const disc = mesh(new THREE.CircleGeometry(1.6, 24), ice, patch.x, ground(patch.z) + .04, patch.z);
        disc.rotation.x = -Math.PI / 2 + Math.atan(.12);
    }
    for (const ramp of SLED_RAMPS) {
        const block = mesh(new THREE.BoxGeometry(2.8, .45, 2.4), gold, ramp.x, ground(ramp.z) + .28, ramp.z);
        block.rotation.x = .27;
    }
    const gifts = SLED_GIFTS.map((gift, i) => {
        const group = new THREE.Group();
        const box = new THREE.Mesh(new THREE.BoxGeometry(.8, .8, .8), material(colors[i % colors.length]!));
        const band = new THREE.Mesh(new THREE.BoxGeometry(.18, .83, .83), ribbon);
        group.add(box, band);
        group.position.set(gift.x, ground(gift.z) + gift.y, gift.z); scene.add(group);
        return group;
    });
    const sleds = new Map<string, Three.Group>();
    let disposed = false;
    let cameraReady = false;
    const cameraTarget = new THREE.Vector3();
    const resize = (): void => {
        const width = Math.max(1, mount.clientWidth), height = Math.max(1, mount.clientHeight);
        camera.aspect = width / height; camera.updateProjectionMatrix(); renderer.setSize(width, height);
    };
    const observer = new ResizeObserver(resize); observer.observe(mount); resize();
    return {
        update: (state, elapsed = 0) => {
            if (disposed) return;
            for (const [i, id] of state.order.entries()) {
                let sled = sleds.get(id);
                if (!sled) {
                    sled = new THREE.Group();
                    const body = new THREE.Mesh(new THREE.BoxGeometry(1.1, .35, 1.8), material(colors[i % colors.length]!));
                    const rider = new THREE.Mesh(new THREE.SphereGeometry(.48, 12, 8), material(0xf5efe4));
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
                    scene.add(sled); sleds.set(id, sled);
                }
                const r = state.racers[id]!;
                sled.position.set(r.x, ground(r.z) + .35 + r.y, r.z);
                sled.rotation.y = r.spin > 0 ? state.time / 100 : 0;
            }
            gifts.forEach((gift, i) => { gift.visible = !state.collected.includes(i); });
            const target = state.racers[playerId] ?? state.racers[state.order[0]!]!;
            const position = new THREE.Vector3(target.x * .6, ground(target.z) + 13, target.z - 18);
            const lookAt = new THREE.Vector3(target.x, ground(target.z + 5) + 1, target.z + 7);
            const blend = cameraReady ? 1 - Math.exp(-Math.max(0, elapsed) / 120) : 1;
            camera.position.lerp(position, blend); cameraTarget.lerp(lookAt, blend);
            cameraReady = true;
            camera.lookAt(cameraTarget);
            renderer.render(scene, camera);
        },
        dispose: () => {
            disposed = true; observer.disconnect();
            scene.traverse((object) => {
                if (object instanceof THREE.Mesh) {
                    const meshObject = object as Three.Mesh;
                    meshObject.geometry.dispose();
                    const materials = Array.isArray(meshObject.material) ? meshObject.material : [meshObject.material];
                    materials.forEach((item) => { item.dispose(); });
                }
                if (object instanceof THREE.Sprite) {
                    const sprite = object as Three.Sprite;
                    sprite.material.map?.dispose(); sprite.material.dispose();
                }
            });
            renderer.dispose(); renderer.domElement.remove();
        }
    };
}
