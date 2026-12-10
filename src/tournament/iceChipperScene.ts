type Three = typeof import('three');
type Vector3 = import('three').Vector3;
type Mesh = import('three').Mesh;

export interface IceChipperSceneOptions {
    seed: string;
    /** Fraction of the iceberg already chipped away, 0–1. */
    chipped: number;
    outfit: string;
    skin: string;
    reducedMotion: boolean;
    onContextLost: () => void;
}

export interface IceChipperScene {
    /** Swing the pickaxe; shards fly from the iceberg where the client point lands, or from its front face. */
    strike: (at?: { clientX: number; clientY: number }) => void;
    /** Remaining iceberg fraction, 0–1. */
    setRemaining: (fraction: number) => void;
    /** Burst the iceberg after the current swing lands. */
    shatter: () => void;
    dispose: () => void;
}

const INK = '#1A1423', SNOW = '#F4F7FB', ICE = '#8FD3E8', FRESH = '#C9F1FB', DEEP = '#4E9FC0', COCOA = '#6B3E26', STEEL = '#A9B6C4';
const SWING_MS = 190, IMPACT_MS = 70, SHARDS = 150;

/** Deterministic PRNG so every client draws the same iceberg for a player and round. */
export function seededRandom(seed: string): () => number {
    let h = 1779033703 ^ seed.length;
    for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = h << 13 | h >>> 19; }
    return () => {
        h = Math.imul(h ^ h >>> 16, 2246822507); h = Math.imul(h ^ h >>> 13, 3266489909); h ^= h >>> 16;
        return (h >>> 0) / 4294967296;
    };
}

/** A jagged, leaning iceberg built from a displaced icosphere, with per-face colours from snow-capped peak to submerged blue. */
function icebergGeometry(THREE: Three, random: () => number, detail: number): import('three').BufferGeometry {
    const geometry = new THREE.IcosahedronGeometry(1, detail);
    const position = geometry.getAttribute('position');
    const bumps = Array.from({ length: 6 }, () => ({
        direction: new THREE.Vector3(random() * 2 - 1, random() * 2 - 1, random() * 2 - 1).normalize(),
        frequency: 2 + random() * 3, phase: random() * Math.PI * 2, amplitude: .05 + random() * .07
    }));
    const peak = new THREE.Vector3(random() * .8 - .4, 1, random() * .5 - .25).normalize();
    const lean = random() * .5 - .25;
    const v = new THREE.Vector3();
    for (let i = 0; i < position.count; i++) {
        v.fromBufferAttribute(position, i).normalize();
        let radius = .92;
        for (const bump of bumps) radius += bump.amplitude * Math.sin(bump.frequency * v.dot(bump.direction) + bump.phase);
        radius += .55 * Math.max(0, v.dot(peak)) ** 5;
        let x = v.x * radius * 1.15, y = v.y * radius, z = v.z * radius * .95;
        if (y > 0) {
            y *= 1.55;
            const taper = 1 - .4 * Math.min(1, y / 1.8);
            x = x * taper + lean * y; z *= taper;
        } else y *= .75;
        position.setXYZ(i, x, y, z);
    }
    const colors = new Float32Array(position.count * 3), color = new THREE.Color();
    for (let i = 0; i < position.count; i += 3) {
        const y = (position.getY(i) + position.getY(i + 1) + position.getY(i + 2)) / 3;
        color.set(y > 1.05 ? SNOW : y > .35 ? '#D8F1F8' : y > -.12 ? ICE : DEEP);
        for (let k = 0; k < 3; k++) color.toArray(colors, (i + k) * 3);
    }
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    return geometry;
}

export function createIceChipperScene(THREE: Three, container: HTMLElement, options: IceChipperSceneOptions): IceChipperScene {
    const random = seededRandom(options.seed);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    const lost = (event: Event): void => { event.preventDefault(); options.onContextLost(); };
    renderer.domElement.addEventListener('webglcontextlost', lost);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    container.appendChild(renderer.domElement);

    const disposables: { dispose: () => void }[] = [];
    const keep = <T extends { dispose: () => void }>(item: T): T => { disposables.push(item); return item; };
    const scene = new THREE.Scene();
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 2; skyCanvas.height = 256;
    const sky = skyCanvas.getContext('2d');
    if (!sky) throw new Error('Sky drawing is unavailable.');
    const gradient = sky.createLinearGradient(0, 0, 0, 256);
    gradient.addColorStop(0, '#5FA9D6'); gradient.addColorStop(.55, '#9ACFE6'); gradient.addColorStop(1, '#E8F7FC');
    sky.fillStyle = gradient; sky.fillRect(0, 0, 2, 256);
    const skyTexture = keep(new THREE.CanvasTexture(skyCanvas));
    skyTexture.colorSpace = THREE.SRGBColorSpace;
    scene.background = skyTexture;
    scene.fog = new THREE.Fog('#D9F0F8', 22, 70);
    scene.add(new THREE.HemisphereLight('#FFF4E0', '#5AA6C8', 2.2));
    const sun = new THREE.DirectionalLight('#FFF4E0', 2.6);
    sun.position.set(-4, 7, 5); scene.add(sun);

    const flat = (color: string, extra: import('three').MeshStandardMaterialParameters = {}): import('three').MeshStandardMaterial =>
        keep(new THREE.MeshStandardMaterial({ color, roughness: .6, flatShading: true, ...extra }));
    const inkMaterial = keep(new THREE.MeshBasicMaterial({ color: INK, side: THREE.BackSide }));
    const outline = (mesh: Mesh, thickness = 1.06): Mesh => {
        const shell = new THREE.Mesh(mesh.geometry, inkMaterial);
        shell.scale.setScalar(thickness); mesh.add(shell); return shell;
    };

    // Water, foam and distant scenery.
    const waterGeometry = keep(new THREE.PlaneGeometry(140, 140, 48, 48));
    const water = new THREE.Mesh(waterGeometry, flat('#287FAA', { roughness: .3 }));
    water.rotation.x = -Math.PI / 2; scene.add(water);
    const waterBase = Float32Array.from(waterGeometry.getAttribute('position').array);
    const foam = new THREE.Mesh(keep(new THREE.RingGeometry(1.15, 1.45, 28)), flat(SNOW));
    foam.rotation.x = -Math.PI / 2; foam.position.y = .04; scene.add(foam);
    const distantIce = flat('#E6F6FB'), mountainSnow = flat(SNOW), mountainRock = flat('#6E93A8');
    for (let i = 0; i < 5; i++) {
        const far = new THREE.Mesh(keep(icebergGeometry(THREE, random, 1)), flat(SNOW, { vertexColors: true }));
        far.position.set((i - 2) * 9 + random() * 4 - 2, -.2, -18 - random() * 14);
        far.scale.setScalar(1.2 + random() * 1.6); far.rotation.y = random() * Math.PI * 2;
        scene.add(far);
    }
    for (let i = 0; i < 7; i++) {
        const height = 6 + random() * 7, x = (i - 3) * 14 + random() * 6;
        const rock = new THREE.Mesh(keep(new THREE.ConeGeometry(height * .75, height, 5)), mountainRock);
        rock.position.set(x, height / 2 - .3, -55); scene.add(rock);
        const cap = new THREE.Mesh(keep(new THREE.ConeGeometry(height * .33, height * .44, 5)), mountainSnow);
        cap.position.set(x, height * .78 - .3, -54.6); scene.add(cap);
    }
    for (let i = 0; i < 10; i++) {
        const angle = (i / 10) * Math.PI * 1.4 - Math.PI * 1.2;
        const floe = new THREE.Mesh(keep(new THREE.CylinderGeometry(.6 + random() * .8, .7 + random() * .8, .18, 6)), distantIce);
        floe.position.set(Math.cos(angle) * (7 + random() * 6), .02, Math.sin(angle) * (7 + random() * 6) - 2);
        floe.rotation.y = random() * 3; scene.add(floe);
    }

    // The player's iceberg.
    const iceberg = new THREE.Group();
    iceberg.position.y = -.1; scene.add(iceberg);
    const bergGeometry = keep(icebergGeometry(THREE, random, 3));
    const berg = new THREE.Mesh(bergGeometry, flat(SNOW, { vertexColors: true, roughness: .22 }));
    outline(berg, 1.025); iceberg.add(berg);
    const bergPosition = bergGeometry.getAttribute('position'), bergColor = bergGeometry.getAttribute('color');
    const original = Float32Array.from(bergPosition.array as Float32Array);
    const front: number[] = [];
    for (let i = 0; i < bergPosition.count; i++) if (bergPosition.getZ(i) > .55 && bergPosition.getY(i) > -.05) front.push(i);
    const fresh = new THREE.Color(FRESH), point = new THREE.Vector3(), base = new THREE.Vector3();
    const dent = (impact: Vector3, depth: number): void => {
        const radius = .32;
        for (let i = 0; i < bergPosition.count; i += 3) {
            let moved = false;
            for (let k = i; k < i + 3; k++) {
                point.fromBufferAttribute(bergPosition, k);
                const distance = point.distanceTo(impact);
                if (distance >= radius) continue;
                base.fromArray(original, k * 3);
                const minimum = base.length() * .35, length = point.length();
                if (length <= minimum) continue;
                point.multiplyScalar(Math.max(minimum, length - depth * (1 - distance / radius)) / length);
                bergPosition.setXYZ(k, point.x, point.y, point.z); moved = true;
            }
            if (moved) for (let k = i; k < i + 3; k++) bergColor.setXYZ(k, fresh.r, fresh.g, fresh.b);
        }
        bergPosition.needsUpdate = bergColor.needsUpdate = true;
        bergGeometry.computeVertexNormals(); bergGeometry.computeBoundingSphere();
    };
    const frontPoint = (): Vector3 => new THREE.Vector3().fromBufferAttribute(bergPosition, front[Math.floor(Math.random() * front.length)] ?? 0);
    for (let i = 0; i < Math.round(options.chipped * 200); i++) dent(frontPoint(), .05);
    const sizeFor = (remaining: number): number => .3 + .7 * Math.max(0, Math.min(1, remaining)) ** .7;
    let targetSize = sizeFor(1 - options.chipped), size = targetSize, broken = options.chipped >= 1;
    iceberg.visible = !broken;

    // First-person arm and pickaxe, pivoting at the shoulder just off-screen.
    const camera = new THREE.PerspectiveCamera(50, 1, .05, 200);
    scene.add(camera);
    const rig = new THREE.Group(); camera.add(rig);
    const shoulder = new THREE.Group(); rig.add(shoulder);
    const box = keep(new THREE.BoxGeometry(1, 1, 1));
    const part = (material: import('three').Material, x: number, y: number, z: number, w: number, h: number, d: number, parent: import('three').Object3D): Mesh => {
        const mesh = new THREE.Mesh(box, material);
        mesh.position.set(x, y, z); mesh.scale.set(w, h, d); parent.add(mesh); outline(mesh, 1.12); return mesh;
    };
    const arm = new THREE.Group(); arm.rotation.set(-.35, 0, .5); shoulder.add(arm);
    part(flat(options.outfit), 0, .17, 0, .12, .36, .12, arm);
    part(flat(SNOW), 0, .36, 0, .135, .06, .135, arm);
    part(flat(options.skin), 0, .43, 0, .1, .1, .11, arm);
    const axe = new THREE.Group(); axe.position.set(0, .43, 0); axe.rotation.z = .2; arm.add(axe);
    part(flat(COCOA), 0, .2, 0, .045, .58, .045, axe);
    part(flat('#D7263D'), 0, -.06, 0, .055, .07, .055, axe);
    const steel = flat(STEEL, { metalness: .4, roughness: .35 });
    part(steel, 0, .5, 0, .1, .09, .075, axe);
    const blade = new THREE.Mesh(keep(new THREE.ConeGeometry(.045, .34, 4)), steel);
    blade.rotation.z = Math.PI / 2 + .3; blade.position.set(-.2, .46, 0); outline(blade, 1.12); axe.add(blade);
    const chisel = new THREE.Mesh(keep(new THREE.ConeGeometry(.045, .18, 4)), steel);
    chisel.rotation.z = -Math.PI / 2 - .3; chisel.position.set(.12, .48, 0); chisel.scale.set(1, 1, .5); outline(chisel, 1.12); axe.add(chisel);
    /** Swing pose: 0 is wound up over the right shoulder, 1 is the pick buried in the ice. */
    const pose = (amount: number): void => { shoulder.rotation.set(.25 - .7 * amount, 0, -.6 + 1.05 * amount); };
    pose(0);

    // Pooled shards.
    const shardGeometries = [keep(new THREE.TetrahedronGeometry(1)), keep(new THREE.OctahedronGeometry(1))];
    const shardMaterials = [flat(SNOW, { roughness: .2 }), flat(FRESH, { roughness: .2 }), flat(ICE, { roughness: .2 })];
    const shards = Array.from({ length: SHARDS }, (_, i) => {
        const mesh = new THREE.Mesh(shardGeometries[i % 2], shardMaterials[i % 3]);
        mesh.visible = false; scene.add(mesh);
        return { mesh, velocity: new THREE.Vector3(), spin: new THREE.Vector3(), life: 0, scale: 0 };
    });
    let nextShard = 0;
    const burst = (at: Vector3, outward: Vector3, count: number, power: number, minScale: number, maxScale: number): void => {
        for (let i = 0; i < count; i++) {
            const shard = shards[nextShard]!; nextShard = (nextShard + 1) % SHARDS;
            shard.mesh.position.copy(at);
            shard.velocity.copy(outward).multiplyScalar(power * (.6 + Math.random()))
                .add(new THREE.Vector3((Math.random() - .5) * 2.4, 1.4 + Math.random() * 2.6, .6 + Math.random() * 1.8));
            shard.spin.set(Math.random() * 14 - 7, Math.random() * 14 - 7, Math.random() * 14 - 7);
            shard.life = .9 + Math.random() * .6;
            shard.scale = minScale + Math.random() * (maxScale - minScale);
            shard.mesh.scale.setScalar(shard.scale); shard.mesh.visible = true;
        }
    };

    const raycaster = new THREE.Raycaster(), pointer = new THREE.Vector2();
    const pending: { at: number; local: Vector3 }[] = [];
    let swingStart = -Infinity, shake = 0, shattering = false;
    const strike = (at?: { clientX: number; clientY: number }): void => {
        if (broken) return;
        let local: Vector3 | undefined;
        if (at) {
            const rect = renderer.domElement.getBoundingClientRect();
            pointer.set((at.clientX - rect.left) / rect.width * 2 - 1, -(at.clientY - rect.top) / rect.height * 2 + 1);
            raycaster.setFromCamera(pointer, camera);
            const hit = raycaster.intersectObject(berg, false)[0];
            if (hit) local = berg.worldToLocal(hit.point.clone());
        }
        swingStart = performance.now();
        pending.push({ at: swingStart + IMPACT_MS, local: local ?? frontPoint() });
    };
    const impact = (local: Vector3, final: boolean): void => {
        const world = berg.localToWorld(local.clone());
        const outward = world.clone().sub(new THREE.Vector3(0, .6, 0)).normalize();
        if (final) {
            broken = true; iceberg.visible = false;
            for (let i = 0; i < SHARDS; i++) {
                const index = Math.floor(Math.random() * bergPosition.count);
                const from = berg.localToWorld(new THREE.Vector3().fromBufferAttribute(bergPosition, index));
                burst(from, from.clone().sub(new THREE.Vector3(0, .4, 0)).normalize(), 1, 3.5, .07, .2);
            }
            shake = options.reducedMotion ? 0 : .16;
            return;
        }
        dent(local, .07);
        burst(world, outward, options.reducedMotion ? 4 : 9, 2.2, .035, .1);
        shake = options.reducedMotion ? 0 : .045;
    };

    const resize = (): void => {
        const width = container.clientWidth, height = Math.max(1, container.clientHeight), aspect = width / height;
        renderer.setSize(width, height, false);
        camera.aspect = aspect; camera.updateProjectionMatrix();
        const distance = Math.max(4.4, 3.3 / (2 * Math.tan(25 * Math.PI / 180) * aspect));
        camera.position.set(0, 1.15, distance); camera.lookAt(0, .7, 0);
        const halfHeight = Math.tan(25 * Math.PI / 180), halfWidth = halfHeight * aspect;
        rig.position.set(Math.min(.6, halfWidth * .86), -halfHeight * 1.12, -1);
        rig.scale.setScalar(Math.min(.85, .38 + aspect * .5));
    };
    const observer = new ResizeObserver(resize); observer.observe(container); resize();

    let last = performance.now();
    const waterPosition = waterGeometry.getAttribute('position');
    const render = (): void => {
        const now = performance.now(), dt = Math.min(.05, (now - last) / 1000), t = now / 1000;
        last = now;
        if (document.hidden) return;
        while (pending.length && pending[0]!.at <= now) { const next = pending.shift()!; impact(next.local, false); }
        if (shattering && !broken && !pending.length && now - swingStart > IMPACT_MS) impact(frontPoint(), true);
        const phase = (now - swingStart) / SWING_MS;
        pose(phase >= 1 ? Math.sin(t * 2) * .02 : phase < .4 ? (phase / .4) ** 2 : (1 - (phase - .4) / .6) ** 2);
        size += (targetSize - size) * Math.min(1, dt * 12);
        iceberg.scale.setScalar(size);
        iceberg.position.y = -.1 + Math.sin(t * .9) * .03;
        iceberg.rotation.z = Math.sin(t * .7) * .012;
        foam.visible = !broken; foam.scale.setScalar(size * (1 + Math.sin(t * 1.7) * .04));
        if (!options.reducedMotion) {
            for (let i = 0; i < waterPosition.count; i++) {
                const x = waterBase[i * 3]!, y = waterBase[i * 3 + 1]!;
                waterPosition.setZ(i, Math.sin(x * .55 + t * 1.1) * .07 + Math.cos(y * .7 + t * 1.4) * .05);
            }
            waterPosition.needsUpdate = true; waterGeometry.computeVertexNormals();
        }
        for (const shard of shards) {
            if (!shard.mesh.visible) continue;
            shard.life -= dt;
            if (shard.life <= 0) { shard.mesh.visible = false; continue; }
            shard.velocity.y -= 9.8 * dt;
            shard.mesh.position.addScaledVector(shard.velocity, dt);
            if (shard.mesh.position.y < 0) { shard.velocity.multiplyScalar(.85); shard.velocity.y = Math.max(shard.velocity.y, -.6); }
            shard.mesh.rotation.x += shard.spin.x * dt; shard.mesh.rotation.y += shard.spin.y * dt; shard.mesh.rotation.z += shard.spin.z * dt;
            shard.mesh.scale.setScalar(shard.scale * Math.min(1, shard.life / .3));
        }
        const baseZ = camera.position.z;
        shake *= Math.max(0, 1 - dt * 14);
        camera.position.x = (Math.random() - .5) * shake; camera.position.y = 1.15 + (Math.random() - .5) * shake;
        renderer.render(scene, camera);
        camera.position.set(0, 1.15, baseZ);
    };
    renderer.setAnimationLoop(render);

    return {
        strike,
        setRemaining: (fraction) => { targetSize = sizeFor(fraction); },
        shatter: () => { shattering = true; },
        dispose: () => {
            renderer.setAnimationLoop(null); observer.disconnect();
            renderer.domElement.removeEventListener('webglcontextlost', lost);
            for (const item of disposables) item.dispose();
            renderer.dispose(); renderer.domElement.remove();
        }
    };
}
