import { useEffect, useRef, useState } from 'react';
import { useGameEnvironment } from './GameEnvironment';
import { environmentPalette, paintEnvironmentTexture } from './arenaTextures';
import { AvatarPortrait } from './AvatarPortrait';
import { addAvatarFigure } from './avatarFigure';
import { createAvatarMarker } from './avatarMarker';
import { createGarland } from './garlandDecoration';
import { createArenaGestures } from './arenaGestures';
import type { Player } from './types';
import '../styles/party-arena.css';

export interface ArenaPoint { x: number; z: number }
export interface ArenaActor extends ArenaPoint { id: string; y?: number; color?: string | undefined; label?: string; jumping?: boolean; kind?: 'elf'; facing?: number }
export interface ArenaProp extends ArenaPoint {
    id: string; kind: 'box' | 'penguin' | 'wall' | 'ramp' | 'pole' | 'face' | 'star';
    y?: number; width?: number; depth?: number; height?: number; color?: string | undefined;
}
export interface ArenaPolygon { id: string; points: ArenaPoint[]; color?: string; height?: number }
export interface ArenaLine { id: string; from: ArenaPoint; to: ArenaPoint; y?: number; color?: string; width?: number; kind?: 'garland' }
export interface ArenaPlatform extends ArenaPoint { id: string; radius: number; color?: string }
interface ArenaProps {
    actors: ArenaActor[]; props?: ArenaProp[]; polygons?: ArenaPolygon[]; lines?: ArenaLine[];
    playerId: string; onMove?: ((point: ArenaPoint) => void) | undefined; onSelect?: ((id: string) => void) | undefined; onTap?: (() => void) | undefined;
    label: string; size?: number; floorRadius?: number; platforms?: ArenaPlatform[]; walking?: boolean; players?: readonly Player[] | undefined; followCamera?: boolean;
}

const colors = ['#D7263D', '#1F7A4D', '#F2B134', '#8FD3E8'];

export function PartyArena(input: ArenaProps): React.ReactNode {
    const environment = useGameEnvironment();
    const mount = useRef<HTMLDivElement>(null);
    const latest = useRef(input);
    const [error, setError] = useState('');
    useEffect(() => { latest.current = input; }, [input]);
    useEffect(() => {
        const container = mount.current;
        if (!container) return;
        let disposed = false;
        let cleanup: (() => void) | undefined;
        void import('three').then((THREE) => {
            if (disposed) return;
            const renderer = new THREE.WebGLRenderer({ antialias: true });
            renderer.domElement.addEventListener('webglcontextlost', (event) => {
                event.preventDefault(); setError('The graphics context was lost. Reload this game to restore it.');
            });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            const palette = environmentPalette[environment.theme];
            renderer.setClearColor(palette.sky);
            container.appendChild(renderer.domElement);
            const scene = new THREE.Scene();
            const camera = new THREE.PerspectiveCamera(45, 1, .1, 250);
            scene.add(new THREE.HemisphereLight('#FFF4E0', '#8FD3E8', 2.5));
            const sun = new THREE.DirectionalLight('#FFF4E0', 3);
            sun.position.set(-8, 18, 10); scene.add(sun);
            const world = new THREE.Group(); scene.add(world);
            const textureCanvas = document.createElement('canvas');
            textureCanvas.width = textureCanvas.height = 256;
            const texturePaint = textureCanvas.getContext('2d');
            if (!texturePaint) throw new Error('Environment texture drawing is unavailable.');
            paintEnvironmentTexture(texturePaint, environment.theme);
            const floorTexture = new THREE.CanvasTexture(textureCanvas);
            floorTexture.colorSpace = THREE.SRGBColorSpace;
            floorTexture.wrapS = floorTexture.wrapT = THREE.RepeatWrapping;
            floorTexture.repeat.set(5, 5);
            const floorMaterial = new THREE.MeshStandardMaterial({ map: floorTexture, roughness: environment.theme === 'ice' ? .3 : .85 });
            const materials = new Map<string, import('three').MeshStandardMaterial>();
            const geometry = new THREE.BoxGeometry(1, 1, 1);
            const platformGeometry = new THREE.CylinderGeometry(1, 1, .4, 64);
            const material = (color: string): import('three').MeshStandardMaterial => {
                let found = materials.get(color);
                if (!found) { found = new THREE.MeshStandardMaterial({ color, roughness: .75, flatShading: true }); materials.set(color, found); }
                return found;
            };
            const cube = (parent: import('three').Group, color: string, x: number, y: number, z: number, w: number, h: number, d: number): import('three').Mesh => {
                const mesh = new THREE.Mesh(geometry, material(color));
                mesh.position.set(x, y, z); mesh.scale.set(w, h, d); parent.add(mesh); return mesh;
            };
            const character = (color: string): import('three').Group => {
                const group = new THREE.Group();
                cube(group, color, 0, .65, 0, .7, 1, .65);
                cube(group, '#F4F7FB', 0, .55, .34, .44, .6, .08);
                cube(group, '#1A1423', -.15, 1, .35, .09, .09, .06);
                cube(group, '#1A1423', .15, 1, .35, .09, .09, .06);
                cube(group, '#F2B134', 0, .86, .4, .18, .12, .18);
                cube(group, '#F2B134', -.22, .1, .14, .24, .15, .45);
                cube(group, '#F2B134', .22, .1, .14, .24, .15, .45);
                cube(group, color, -.46, .65, 0, .2, .6, .24);
                cube(group, color, .46, .65, 0, .2, .6, .24);
                return group;
            };
            const actors = new Map<string, import('three').Group>();
            const markers = new Map<string, () => void>();
            const props = new THREE.Group(), polygons = new THREE.Group(), lines = new THREE.Group();
            const lineObjects = new Map<string, { group: import('three').Group; signature: string; dispose: () => void }>();
            world.add(props, polygons, lines);
            const scenery = new THREE.Group(); world.add(scenery);
            const edge = (latest.current.size ?? 8) + 2;
            const iceFloes = environment.theme === 'ice' && !!latest.current.platforms;
            const mountainGeometry = iceFloes ? new THREE.ConeGeometry(1, 1, 5) : undefined;
            const foamGeometry = iceFloes ? new THREE.RingGeometry(1, 1.04, 64) : undefined;
            const waterGeometry = iceFloes ? new THREE.PlaneGeometry(140, 140, 32, 32) : undefined;
            const waterMaterial = iceFloes ? new THREE.MeshStandardMaterial({ color: '#287FAA', roughness: .3, flatShading: true }) : undefined;
            if (waterGeometry && waterMaterial) {
                const water = new THREE.Mesh(waterGeometry, waterMaterial);
                water.rotation.x = -Math.PI / 2; water.position.y = -.32; scenery.add(water);
                scene.fog = new THREE.Fog('#D9F0F8', 35, 100);
            }
            const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
            for (let i = 0; i < 8; i++) {
                const x = (i - 3.5) * edge / 4, z = -edge;
                if (iceFloes && mountainGeometry) {
                    const height = 3 + i % 3;
                    const mountain = new THREE.Mesh(mountainGeometry, material('#6E93A8'));
                    mountain.position.set(x * 1.8, height / 2 - .3, z - 8);
                    mountain.scale.set(height * .75, height, height * .75); scenery.add(mountain);
                    const snow = new THREE.Mesh(mountainGeometry, material('#F4F7FB'));
                    snow.position.set(x * 1.8, height * .78 - .3, z - 7.8);
                    snow.scale.set(height * .33, height * .44, height * .33); scenery.add(snow);
                } else if (environment.theme === 'forest' || environment.theme === 'ice') {
                    cube(scenery, '#6B3E26', x, .8, z, .5, 1.6, .5);
                    for (let tier = 0; tier < 3; tier++) {
                        cube(scenery, '#1F7A4D', x, 1.5 + tier * .8, z, 2.5 - tier * .6, .9, 2.5 - tier * .6);
                        cube(scenery, '#F4F7FB', x, 2 + tier * .8, z, 2.6 - tier * .6, .15, 2.6 - tier * .6);
                    }
                } else if (environment.theme === 'kitchen' || environment.theme === 'workshop') {
                    cube(scenery, palette.trim, x, 1.1, z, edge / 4 - .1, 2.2, 1.5);
                    cube(scenery, '#FFF4E0', x, 2.3, z, edge / 4, .2, 1.7);
                    cube(scenery, '#F2B134', x, 1.3, z + .8, .25, .1, .1);
                    cube(scenery, '#D7263D', x, 2.6, z, .5, .5, .5);
                } else if (environment.theme === 'village') {
                    cube(scenery, i % 2 ? '#D7263D' : '#1F7A4D', x, 1.1, z, 1.7, 2.2, 1.5);
                    cube(scenery, '#FFF4E0', x, 2.3, z, 2, .3, 1.8);
                    cube(scenery, '#F2B134', x, 1.3, z + .8, .6, .7, .1);
                } else {
                    cube(scenery, '#F2B134', x, 1 + i % 3, z, .45, .45, .45);
                    cube(scenery, '#FFF4E0', x, 1 + i % 3, z, .15, 1, .15);
                }
            }
            if (environment.theme === 'ice') {
                if (!iceFloes) cube(scenery, '#287FAA', 0, -.65, 0, edge * 3, .3, edge * 3);
                for (let i = 0; i < 12; i++) {
                    const angle = i * Math.PI / 6;
                    const floe = cube(scenery, '#F4F7FB', Math.sin(angle) * (edge + 2), -.3,
                        Math.cos(angle) * (edge + 2), 1.8 + i % 3, .45, 1.7);
                    floe.rotation.y = angle;
                }
            }
            let signature = '';
            const dynamicGeometries: import('three').BufferGeometry[] = [];
            const resize = (): void => {
                const width = container.clientWidth, height = container.clientHeight;
                renderer.setSize(width, height, false);
                camera.aspect = width / Math.max(1, height); camera.updateProjectionMatrix();
            };
            const observer = new ResizeObserver(resize); observer.observe(container); resize();
            const raycaster = new THREE.Raycaster();
            const pointer = new THREE.Vector2();
            const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
            const hit = new THREE.Vector3();
            let movementTarget: ArenaPoint | undefined;
            let lastMove = 0;
            const pointAt = (event: Pick<PointerEvent, 'clientX' | 'clientY'>): void => {
                const rect = renderer.domElement.getBoundingClientRect();
                pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, -(event.clientY - rect.top) / rect.height * 2 + 1);
                raycaster.setFromCamera(pointer, camera);
            };
            const move = (event: Pick<PointerEvent, 'clientX' | 'clientY'>): void => {
                if (!latest.current.onMove) return;
                pointAt(event);
                if (raycaster.ray.intersectPlane(ground, hit)) {
                    const size = latest.current.size ?? 8;
                    const target = { x: Math.max(-size, Math.min(size, hit.x)), z: Math.max(-size, Math.min(size, hit.z)) };
                    if (latest.current.walking) movementTarget = target;
                    else latest.current.onMove(target);
                }

            };
            const gesture = createArenaGestures({
                canTap: () => !!latest.current.onTap,
                tap: () => { latest.current.onTap?.(); },
                move,
                stop: () => { movementTarget = undefined; }
            });
            const down = (event: PointerEvent): void => {
                if (!event.isPrimary || event.button !== 0) return;
                container.focus();
                pointAt(event);
                const selected = raycaster.intersectObjects(props.children, true).find((item) => typeof item.object.userData['id'] === 'string');
                if (selected && latest.current.onSelect) { movementTarget = undefined; latest.current.onSelect(String(selected.object.userData['id'])); return; }
                if (gesture.down(event)) renderer.domElement.setPointerCapture(event.pointerId);
            };
            const drag = (event: PointerEvent): void => { gesture.move(event); };
            const up = (event: PointerEvent): void => { gesture.up(event); };
            const cancel = (event: PointerEvent): void => { gesture.cancel(event); };
            const keydown = (event: KeyboardEvent): void => {
                const me = latest.current.actors.find((actor) => actor.id === latest.current.playerId);
                if (!me || !latest.current.onMove) return;
                const directions: Record<string, ArenaPoint> = { ArrowUp: { x: 0, z: -1 }, ArrowDown: { x: 0, z: 1 }, ArrowLeft: { x: -1, z: 0 }, ArrowRight: { x: 1, z: 0 } };
                const aliases: Record<string, string> = { w: 'ArrowUp', a: 'ArrowLeft', s: 'ArrowDown', d: 'ArrowRight' };
                const direction = directions[event.key] ?? (latest.current.followCamera !== undefined ? directions[aliases[event.key.toLowerCase()] ?? ''] : undefined);
                if (!direction) return;
                event.preventDefault();
                if (latest.current.walking) movementTarget = { x: me.x + direction.x * .5, z: me.z + direction.z * .5 };
                else latest.current.onMove({ x: me.x + direction.x * .5, z: me.z + direction.z * .5 });
            };
            renderer.domElement.addEventListener('pointerdown', down);
            renderer.domElement.addEventListener('pointermove', drag);
            renderer.domElement.addEventListener('pointerup', up);
            renderer.domElement.addEventListener('pointercancel', cancel);
            renderer.domElement.addEventListener('lostpointercapture', cancel);
            container.addEventListener('keydown', keydown);
            const render = (): void => {
                const current = latest.current, size = current.size ?? 8;
                if (!current.onMove) movementTarget = undefined;
                if (movementTarget && current.onMove && !document.hidden && performance.now() - lastMove >= 100) {
                    const me = current.actors.find((actor) => actor.id === current.playerId);
                    if (me) {
                        const dx = movementTarget.x - me.x, dz = movementTarget.z - me.z;
                        const distance = Math.hypot(dx, dz);
                        if (distance < .05) movementTarget = undefined;
                        else {
                            const fraction = Math.min(1, .3 / distance);
                            lastMove = performance.now();
                            current.onMove({ x: me.x + dx * fraction, z: me.z + dz * fraction });
                        }
                    }
                }
                const nextSignature = JSON.stringify([size, current.floorRadius, current.platforms, current.props, current.polygons]);
                if (signature !== nextSignature) {
                    signature = nextSignature;
                    props.clear(); polygons.clear();
                    for (const item of dynamicGeometries) item.dispose();
                    dynamicGeometries.length = 0;
                    if (current.platforms) {
                        for (const platform of current.platforms) {
                            const rim = new THREE.Mesh(platformGeometry, material(iceFloes ? '#8FD3E8' : platform.color ?? palette.trim));
                            rim.position.set(platform.x, -.3, platform.z);
                            rim.scale.set(platform.radius + .08, 1, platform.radius + .08);
                            polygons.add(rim);
                            const floor = new THREE.Mesh(platformGeometry, floorMaterial);
                            floor.position.set(platform.x, -.2, platform.z);
                            floor.scale.set(platform.radius, 1, platform.radius);
                            polygons.add(floor);
                            if (foamGeometry) {
                                const foam = new THREE.Mesh(foamGeometry, material('#F4F7FB'));
                                foam.rotation.x = -Math.PI / 2; foam.position.set(platform.x, -.26, platform.z);
                                foam.scale.setScalar(platform.radius + .12); polygons.add(foam);
                            }
                        }
                    } else {
                        const floor = new THREE.Mesh(current.floorRadius ? platformGeometry : geometry, floorMaterial);
                        floor.position.y = -.2;
                        if (current.floorRadius) floor.scale.set(current.floorRadius, 1, current.floorRadius);
                        else floor.scale.set(size * 2 + 2, .4, size * 2 + 2);
                        polygons.add(floor);
                    }
                    for (const polygon of current.polygons ?? []) {
                        if (polygon.points.length < 3) continue;
                        const shape = new THREE.Shape();
                        polygon.points.forEach((point, i) => { if (i === 0) shape.moveTo(point.x, -point.z); else shape.lineTo(point.x, -point.z); });
                        shape.closePath();
                        const shapeGeometry = new THREE.ExtrudeGeometry(shape, { depth: polygon.height ?? .4, bevelEnabled: false });
                        dynamicGeometries.push(shapeGeometry);
                        const mesh = new THREE.Mesh(shapeGeometry, material(polygon.color ?? '#6B3E26'));
                        mesh.rotation.x = -Math.PI / 2; polygons.add(mesh);
                    }
                    for (const prop of current.props ?? []) {
                        const group = prop.kind === 'penguin' ? character(prop.color ?? '#14233C') : new THREE.Group();
                        if (prop.kind !== 'penguin') cube(group, prop.color ?? '#F2B134', 0, (prop.height ?? .8) / 2, 0, prop.width ?? .8, prop.height ?? .8, prop.depth ?? .8);
                        group.position.set(prop.x, prop.y ?? 0, prop.z);
                        group.traverse((object) => { object.userData['id'] = prop.id; });
                        props.add(group);
                    }
                }
                const currentLines = current.lines ?? [];
                for (const [id, object] of lineObjects) if (!currentLines.some((line) => line.id === id)) {
                    lines.remove(object.group); object.dispose(); lineObjects.delete(id);
                }
                currentLines.forEach((line) => {
                    const a = new THREE.Vector3(line.from.x, line.y ?? .7, line.from.z);
                    const b = new THREE.Vector3(line.to.x, line.y ?? .7, line.to.z);
                    const length = a.distanceTo(b), width = line.width ?? .1, color = line.color ?? '#FFF4E0';
                    const signature = JSON.stringify([line.kind, width, color, line.kind === 'garland' ? Math.round(length * 10000) : 0]);
                    let object = lineObjects.get(line.id);
                    if (object?.signature !== signature) {
                        if (object) { lines.remove(object.group); object.dispose(); }
                        const built = line.kind === 'garland' ? createGarland(THREE, length, width, color)
                            : { group: new THREE.Group(), dispose: () => undefined };
                        if (line.kind !== 'garland') cube(built.group, color, 0, 0, 0, width, 1, width);
                        object = { ...built, signature };
                        lineObjects.set(line.id, object); lines.add(object.group);
                    }
                    object.group.scale.y = line.kind === 'garland' ? 1 : length;
                    object.group.position.copy(a).add(b).multiplyScalar(.5);
                    object.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
                });
                for (const [id, group] of actors) if (!current.actors.some((actor) => actor.id === id)) {
                    world.remove(group); actors.delete(id); markers.get(id)?.(); markers.delete(id);
                }
                current.actors.forEach((actor, index) => {
                    let group = actors.get(actor.id);
                    const avatarId = current.players?.find((player) => player.id === actor.id)?.avatarId ?? null;
                    if (group && (group.userData['avatarId'] !== avatarId || group.userData['kind'] !== actor.kind)) {
                        world.remove(group); actors.delete(actor.id); markers.get(actor.id)?.(); markers.delete(actor.id); group = undefined;
                    }
                    if (!group) {
                        group = new THREE.Group();
                        group.userData['avatarId'] = avatarId;
                        group.userData['kind'] = actor.kind;
                        addAvatarFigure((color, x, y, z, w, h, d) => { cube(group!, color, x, y, z, w, h, d); }, avatarId, 'person', actor.color ?? colors[index % colors.length]!);
                        if (actor.kind === 'elf') {
                            cube(group, '#20754e', 0, 1.85, 0, .65, .3, .55);
                            cube(group, '#4bba83', .14, 2.06, 0, .35, .2, .4);
                            cube(group, '#ffda75', .32, 2.13, 0, .15, .15, .15);
                            cube(group, '#ffda75', 0, .52, .23, .18, .16, .06);
                        } else {
                            const marker = createAvatarMarker(THREE, avatarId, index + 1);
                            marker.sprite.position.y = 2.6; marker.sprite.scale.set(.8, .8, 1); group.add(marker.sprite);
                            markers.set(actor.id, marker.dispose);
                        }
                        actors.set(actor.id, group); world.add(group); group.position.set(actor.x, actor.y ?? 0, actor.z);
                    }
                    const jump = actor.jumping ? Math.abs(Math.sin(performance.now() / 300)) * 1.1 : 0;
                    const target = new THREE.Vector3(actor.x, (actor.y ?? 0) + jump, actor.z);
                    group.position.lerp(target, .3);
                    if (actor.facing !== undefined) group.rotation.y = actor.facing;
                    if (actor.id === current.playerId) group.scale.setScalar(1.15);
                });
                const followed = current.followCamera ? actors.get(current.playerId) : undefined;
                if (followed) {
                    const zoom = Math.max(1, .75 / camera.aspect);
                    camera.position.set(followed.position.x, 13 * zoom, followed.position.z + 10 * zoom);
                    camera.lookAt(followed.position.x, 0, followed.position.z);
                } else {
                    camera.position.set(0, size * 1.7 + 6, size * 1.4 + 6);
                    camera.position.multiplyScalar(Math.max(1, 1 / camera.aspect));
                    camera.lookAt(0, 0, 0);
                }
                if (waterGeometry && !reducedMotion && !document.hidden) {
                    const position = waterGeometry.getAttribute('position'), time = performance.now() / 1000;
                    for (let i = 0; i < position.count; i++) {
                        position.setZ(i, Math.sin(position.getX(i) * .8 + time) * .025 + Math.cos(position.getY(i) * .65 + time * .8) * .02);
                    }
                    position.needsUpdate = true; waterGeometry.computeVertexNormals();
                }
                if (!document.hidden) renderer.render(scene, camera);
            };
            renderer.setAnimationLoop(render);
            cleanup = () => {
                renderer.setAnimationLoop(null); observer.disconnect();
                renderer.domElement.removeEventListener('pointerdown', down); renderer.domElement.removeEventListener('pointermove', drag);
                renderer.domElement.removeEventListener('pointerup', up); renderer.domElement.removeEventListener('pointercancel', cancel);
                renderer.domElement.removeEventListener('lostpointercapture', cancel);
                container.removeEventListener('keydown', keydown);
                geometry.dispose(); platformGeometry.dispose(); for (const item of dynamicGeometries) item.dispose(); for (const item of materials.values()) item.dispose();
                for (const object of lineObjects.values()) object.dispose();
                for (const disposeMarker of markers.values()) disposeMarker();
                floorTexture.dispose(); floorMaterial.dispose();
                mountainGeometry?.dispose(); foamGeometry?.dispose(); waterGeometry?.dispose(); waterMaterial?.dispose();
                renderer.dispose(); renderer.domElement.remove();
            };
        }).catch((caught: unknown) => {
            cleanup?.();
            if (!disposed) setError(caught instanceof Error ? caught.message : 'The 3D arena could not start.');
        });
        return () => { disposed = true; cleanup?.(); };
    }, [environment.theme]);
    return <>
        {error && <p role="alert">3D rendering unavailable: {error}</p>}
        <div ref={mount} className="party-arena" tabIndex={0} role="application" aria-label={input.label} />
        {input.onMove && <p className="hint">{input.onTap ? 'Drag your finger across the arena to move; tap to jump.' : 'Drag or tap the arena to move.'} Focus the arena and use arrow keys with a keyboard.</p>}
        <div className="party-roster">{input.actors.map((actor, i) => <span key={actor.id}><AvatarPortrait avatarId={input.players?.find((player) => player.id === actor.id)?.avatarId ?? null} /> {i + 1}: {actor.label ?? actor.id}{actor.id === input.playerId ? ' (you)' : ''}</span>)}</div>
    </>;
}

export default PartyArena;
