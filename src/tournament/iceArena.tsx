import { useEffect, useRef, useState } from 'react';
import { ArcadeJoystick } from './ArcadeJoystick';
import { ARROW_MS, iceState, SLIDE_MS, type IceState, type Vector } from './iceBump';
import { aimToWorld, edgeProximity, joystickAim, limitAim, pullToAim, skyAt, wingFlapsPerSecond, wrapAngle } from './iceMath';
import type { PlayerGameProps } from './types';
import { paintEnvironmentTexture } from './arenaTextures';
import { AvatarPortrait } from './AvatarPortrait';
import { avatarLooks } from './avatarLooks';
import { addAvatarFigure } from './avatarFigure';
import { createAvatarMarker } from './avatarMarker';
import '../styles/ice-arena.css';

const COLORS = ['#D7263D', '#1F7A4D', '#F2B134', '#8FD3E8'];
// Penguins 5+ reuse the four festive colours, so each repeat set adds a pattern (roster) and accessory (3D).
const PATTERNS = ['solid', 'dot', 'stripe', 'ring'] as const;
export const penguinLook = (index: number): { color: string; pattern: typeof PATTERNS[number] } =>
    ({ color: COLORS[index % COLORS.length]!, pattern: PATTERNS[Math.floor(index / COLORS.length) % PATTERNS.length]! });
const CAMERA_BACK = 8.5, CAMERA_HEIGHT = 5, CAMERA_AHEAD = 4;
/** Approximate glide distance per unit of launch power (matches the slide simulation's friction). */
const GLIDE_PER_POWER = 5.8;
const localHours = (): number => { const now = new Date(); return now.getHours() + now.getMinutes() / 60; };

function slideProgress(data: IceState, now: number): { arrows: boolean; progress: number } {
    const elapsed = ARROW_MS + SLIDE_MS - (data.deadline - now);
    return { arrows: elapsed < ARROW_MS, progress: Math.max(0, Math.min(1, (elapsed - ARROW_MS) / SLIDE_MS)) };
}

export function IceArena({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = iceState(round);
    const latest = useRef<IceState>(data);
    const roster = useRef(players);
    const avatarKey = data.order.map((id) => players?.find((player) => player.id === id)?.avatarId ?? '').join('|');
    const clockOffset = useRef(hostClockOffset);
    const mount = useRef<HTMLDivElement>(null);
    const sling = useRef<HTMLSpanElement>(null);
    const view = useRef<Vector>({ x: 0, z: -1 });
    const drag = useRef<{ id: number; x: number; y: number } | null>(null);
    // The aim is relative to the camera: x launches right, z launches toward the middle of the rink.
    const [aimState, setAimState] = useState<{ turn: number; vector: Vector }>({ turn: data.turn, vector: { x: 0, z: 0 } });
    const [time, setTime] = useState(() => Date.now());
    const [error, setError] = useState('');
    const mine = Object.hasOwn(data.players, playerId) ? data.players[playerId] : undefined;
    const locked = Object.hasOwn(data.moves, playerId);
    const canAim = !!mine?.alive && data.phase === 'aim' && !locked;
    const aim = aimState.turn === data.turn ? aimState.vector : { x: 0, z: 0 };
    const setAim = (vector: Vector): void => { setAimState({ turn: data.turn, vector }); };

    useEffect(() => { latest.current = data; }, [data]);
    useEffect(() => { roster.current = players; }, [players]);
    useEffect(() => { clockOffset.current = hostClockOffset; }, [hostClockOffset]);

    useEffect(() => {
        const timer = window.setInterval(() => { setTime(Date.now()); }, 100);
        return () => { clearInterval(timer); };
    }, []);

    useEffect(() => {
        const container = mount.current;
        if (!container) return;
        let disposed = false;
        let cleanup: (() => void) | undefined;
        void import('three').then((THREE) => {
            if (disposed) return;
            type Mesh = import('three').Mesh;
            type Group = import('three').Group;
            const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            container.appendChild(renderer.domElement);
            const scene = new THREE.Scene();
            const fog = new THREE.Fog(0xd4f0ff, 45, 115);
            scene.fog = fog;
            const camera = new THREE.PerspectiveCamera(50, 1, .1, 160);
            const ambient = new THREE.HemisphereLight(0xffffff, 0x8fd3e8, 3);
            scene.add(ambient);
            const light = new THREE.DirectionalLight(0xffffff, 2.5);
            scene.add(light);
            const materials = new Map<number, import('three').Material>();
            const extras: import('three').Material[] = [];
            const geometries: import('three').BufferGeometry[] = [];

            // Sky dome with a vertical gradient, plus a sun (or moon) disc, recoloured from the local time of day.
            const skyGeometry = new THREE.SphereGeometry(130, 32, 16);
            skyGeometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(skyGeometry.attributes['position']!.count * 3), 3));
            const skyMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
            const sky = new THREE.Mesh(skyGeometry, skyMaterial);
            const sunMaterial = new THREE.MeshBasicMaterial({ color: 0xfff6e2, fog: false });
            const sunGeometry = new THREE.CircleGeometry(7, 24);
            const sun = new THREE.Mesh(sunGeometry, sunMaterial);
            geometries.push(skyGeometry, sunGeometry); extras.push(skyMaterial, sunMaterial);
            scene.add(sky, sun);

            // Water: a soft procedural ripple texture tinted by the time-of-day water colour.
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 256;
            const paint = canvas.getContext('2d')!;
            paint.fillStyle = '#dcdcdc'; paint.fillRect(0, 0, 256, 256);
            let seed = 7;
            const random = (): number => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
            for (let i = 0; i < 90; i++) {
                const x = random() * 256, y = random() * 256, w = 12 + random() * 40, light = random() > .45;
                paint.strokeStyle = light ? `rgba(255,255,255,${.35 + random() * .4})` : `rgba(70,90,110,${.12 + random() * .15})`;
                paint.lineWidth = 1.5 + random() * 2.5;
                for (const dx of [-256, 0, 256]) for (const dy of [-256, 0, 256]) {
                    paint.beginPath(); paint.moveTo(x + dx - w, y + dy);
                    paint.quadraticCurveTo(x + dx, y + dy - 5 - random() * 4, x + dx + w, y + dy); paint.stroke();
                }
            }
            const waterTexture = new THREE.CanvasTexture(canvas);
            waterTexture.wrapS = waterTexture.wrapT = THREE.RepeatWrapping;
            waterTexture.repeat.set(22, 22);
            waterTexture.colorSpace = THREE.SRGBColorSpace;
            const waterMaterial = new THREE.MeshStandardMaterial({ color: 0x2f8fc4, map: waterTexture, roughness: .35, metalness: .1 });
            const iceCanvas = document.createElement('canvas');
            iceCanvas.width = iceCanvas.height = 256;
            const icePaint = iceCanvas.getContext('2d');
            if (!icePaint) throw new Error('Ice texture drawing is unavailable.');
            paintEnvironmentTexture(icePaint, 'ice');
            const iceTexture = new THREE.CanvasTexture(iceCanvas);
            iceTexture.wrapS = iceTexture.wrapT = THREE.RepeatWrapping;
            iceTexture.repeat.set(4, 4); iceTexture.colorSpace = THREE.SRGBColorSpace;
            const rinkMaterial = new THREE.MeshStandardMaterial({ color: 0xc9f0fb, map: iceTexture, roughness: .25, flatShading: true });
            extras.push(waterMaterial, rinkMaterial);

            const zenith = new THREE.Color(), horizon = new THREE.Color(), shade = new THREE.Color();
            const applySky = (): void => {
                const palette = skyAt(localHours());
                zenith.setHex(palette.zenith); horizon.setHex(palette.horizon);
                const positions = skyGeometry.attributes['position']!, colors = skyGeometry.attributes['color']!;
                for (let i = 0; i < positions.count; i++) {
                    const height = Math.max(0, positions.getY(i) / 130);
                    shade.copy(horizon).lerp(zenith, Math.pow(height, .6));
                    colors.setXYZ(i, shade.r, shade.g, shade.b);
                }
                colors.needsUpdate = true;
                fog.color.setHex(palette.horizon);
                renderer.setClearColor(palette.horizon);
                waterMaterial.color.setHex(palette.water);
                rinkMaterial.color.setHex(palette.ice);
                ambient.color.setHex(mixWhite(palette.zenith)); ambient.groundColor.setHex(palette.water); ambient.intensity = palette.ambient;
                light.color.setHex(palette.sun); light.intensity = palette.sunIntensity;
                light.position.set(palette.light.x * 40, palette.light.y * 40, palette.light.z * 40);
                sunMaterial.color.setHex(palette.sun);
                // Place the disc just above the horizon in the light's direction, facing the rink.
                sun.position.set(palette.light.x * 115, Math.max(12, palette.light.y * 115), palette.light.z * 115);
                sun.lookAt(0, 0, 0);
            };
            const mixWhite = (color: number): number => shade.setHex(color).lerp(new THREE.Color(0xffffff), .6).getHex();
            const mesh = (geometry: import('three').BufferGeometry, color: number): Mesh => {
                let material = materials.get(color);
                if (!material) { material = new THREE.MeshStandardMaterial({ color, roughness: .8, flatShading: true }); materials.set(color, material); }
                geometries.push(geometry); return new THREE.Mesh(geometry, material);
            };
            const place = (parent: Group, part: Mesh, x: number, y: number, z: number): Mesh => { part.position.set(x, y, z); parent.add(part); return part; };

            const rinkGeometry = new THREE.CylinderGeometry(1, 1, .45, 64);
            geometries.push(rinkGeometry);
            const rink = new THREE.Mesh(rinkGeometry, rinkMaterial);
            rink.position.y = -.25; scene.add(rink);

            // Backdrop: rippling water with drifting ice floes, igloos and pines, all well outside the largest rink.
            const waterGeometry = new THREE.CircleGeometry(125, 48);
            geometries.push(waterGeometry);
            const water = new THREE.Mesh(waterGeometry, waterMaterial);
            water.rotation.x = -Math.PI / 2; water.position.y = -.3; scene.add(water);
            const floes: { group: Group; baseY: number; phase: number }[] = [];
            for (let i = 0; i < 16; i++) {
                const angle = i * 2.399, distance = 18 + ((i * 5) % 8) * 2.5, size = 2.6 + (i % 3) * .7;
                const x = Math.sin(angle) * distance, z = Math.cos(angle) * distance;
                const group = new THREE.Group();
                group.position.set(x, 0, z); group.rotation.y = i;
                place(group, mesh(new THREE.CylinderGeometry(size, size * 1.1, .6, 7), 0xf4f7fb), 0, -.28, 0);
                place(group, mesh(new THREE.CylinderGeometry(size * .96, size * 1.02, .2, 7), 0x8fd3e8), 0, -.62, 0);
                if (i % 4 === 0) {
                    const igloo = new THREE.Group();
                    igloo.rotation.y = Math.atan2(-x, -z) - group.rotation.y;
                    const dome = place(igloo, mesh(new THREE.SphereGeometry(1.8, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), 0xf4f7fb), 0, 0, 0);
                    dome.scale.y = .9;
                    place(igloo, mesh(new THREE.BoxGeometry(1.5, 1.2, 1.5), 0xf4f7fb), 0, .6, 1.7);
                    place(igloo, mesh(new THREE.BoxGeometry(.8, .85, .12), 0x1a1423), 0, .45, 2.47);
                    place(igloo, mesh(new THREE.BoxGeometry(2.9, .12, .12), 0x8fd3e8), 0, 1.0, 0);
                    group.add(igloo); igloo.position.set(0, 0, -.2);
                } else if (i % 4 === 2) {
                    for (const [tx, tz, scale] of [[-.8, .3, 1], [.9, -.4, .75]] as const) {
                        place(group, mesh(new THREE.BoxGeometry(.3 * scale, .6 * scale, .3 * scale), 0x6b3e26), tx, .3 * scale, tz);
                        for (let tier = 0; tier < 3; tier++) {
                            place(group, mesh(new THREE.ConeGeometry((1.0 - tier * .25) * scale, 1.1 * scale, 5), 0x1f7a4d), tx, (.9 + tier * .6) * scale, tz);
                        }
                    }
                }
                scene.add(group); floes.push({ group, baseY: 0, phase: i * 1.7 });
            }

            const markers: (() => void)[] = [];
            const pieces = new Map<string, { group: Group; wings: Group[]; phase: number; heading: number | undefined; arrow: Group; shaft: Mesh; outline: Mesh; head: Mesh }>();
            for (const [index, id] of latest.current.order.entries()) {
                const group = new THREE.Group();
                const wings: Group[] = [];
                const look = penguinLook(index);
                const avatarId = roster.current?.find((player) => player.id === id)?.avatarId ?? null;
                const color = Number.parseInt((avatarId ? avatarLooks[avatarId].outfit : look.color).slice(1), 16);
                const block = (width: number, height: number, depth: number, tint: number, x: number, y: number, z: number): Mesh =>
                    place(group, mesh(new THREE.BoxGeometry(width, height, depth), tint), x, y, z);
                block(.8, .83, .65, color, 0, .6, 0);
                block(.7, .54, .62, color, 0, 1.22, 0);
                block(.54, .63, .08, 0xf4f7fb, 0, .59, .36);
                block(.54, .28, .08, 0xf4f7fb, 0, 1.18, .34);
                for (const x of [-.15, .15]) {
                    block(.09, .12, .07, 0x1a1423, x, 1.25, .41);
                    block(.035, .035, .02, 0xf4f7fb, x - .015, 1.28, .45);
                }
                block(.19, .12, .2, 0xf2b134, 0, 1.08, .45);
                for (const side of [-1, 1]) {
                    const wing = new THREE.Group();
                    wing.position.set(side * .42, 1.0, 0);
                    place(wing, mesh(new THREE.BoxGeometry(.2, .66, .5), color), side * .08, -.33, 0);
                    group.add(wing); wings.push(wing);
                    block(.3, .15, .4, 0xf2b134, side * .22, .08, .16);
                }
                if (!avatarId && (look.pattern === 'dot' || look.pattern === 'ring')) {
                    block(.74, .1, .66, 0xf4f7fb, 0, 1.52, 0);
                    block(.5, .3, .46, color, 0, 1.72, 0);
                    block(.18, .18, .18, 0xf4f7fb, 0, 1.94, 0);
                }
                if (!avatarId && (look.pattern === 'stripe' || look.pattern === 'ring')) {
                    block(.84, .14, .69, 0xf4f7fb, 0, .98, 0);
                    block(.16, .36, .08, 0xf4f7fb, .22, .76, .36);
                }
                if (avatarId) addAvatarFigure((tint, x, y, z, w, h, d) => { block(w, h, d, Number.parseInt(tint.slice(1), 16), x, y, z); }, avatarId, 'penguin');
                const portrait = createAvatarMarker(THREE, avatarId, index + 1);
                portrait.sprite.position.y = 2.35; portrait.sprite.scale.set(.8, .8, 1);
                group.add(portrait.sprite); markers.push(portrait.dispose);
                if (id === playerId) {
                    const marker = new THREE.Mesh(new THREE.TorusGeometry(.62, .06, 8, 32), new THREE.MeshBasicMaterial({ color: 0xf2b134 }));
                    geometries.push(marker.geometry); extras.push(marker.material);
                    marker.rotation.x = -Math.PI / 2; marker.position.y = .03; group.add(marker);
                }
                // Launch arrow, shown on the ice for every penguin just before the slide.
                const arrow = new THREE.Group();
                const arrowMaterial = new THREE.MeshBasicMaterial({ color });
                const outlineMaterial = new THREE.MeshBasicMaterial({ color: 0x1a1423 });
                const shaftGeometry = new THREE.BoxGeometry(.38, .1, 1), headGeometry = new THREE.ConeGeometry(.62, .95, 3);
                const outlineGeometry = new THREE.BoxGeometry(.56, .06, 1);
                geometries.push(shaftGeometry, headGeometry, outlineGeometry); extras.push(arrowMaterial, outlineMaterial);
                const outline = new THREE.Mesh(outlineGeometry, outlineMaterial);
                const shaft = new THREE.Mesh(shaftGeometry, arrowMaterial);
                const head = new THREE.Mesh(headGeometry, arrowMaterial);
                head.rotation.x = Math.PI / 2; head.scale.z = .2;
                outline.position.y = .06; shaft.position.y = .12; head.position.y = .12;
                arrow.add(outline, shaft, head); arrow.visible = false; scene.add(arrow);
                scene.add(group); pieces.set(id, { group, wings, phase: index * 1.3, heading: undefined, arrow, shaft, outline, head });
            }

            const resize = (): void => {
                const width = container.clientWidth, height = container.clientHeight;
                if (!width || !height) return;
                renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
            };
            applySky();
            const skyTimer = window.setInterval(applySky, 60_000);
            const observer = new ResizeObserver(resize); observer.observe(container); resize();
            const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
            const cameraTarget = new THREE.Vector3(), lookTarget = new THREE.Vector3(), look = new THREE.Vector3(), direction = new THREE.Vector3();
            let cameraHeading: number | undefined, cameraReady = false, animation = 0, previousTime: number | undefined;

            const draw = (timestamp: number): void => {
                const elapsed = previousTime === undefined ? 0 : Math.min((timestamp - previousTime) / 1000, .1);
                previousTime = timestamp;
                const current = latest.current;
                rink.scale.set(current.radius, 1, current.radius);
                let display = current.players;
                let showArrows = false;
                if (current.phase === 'slide' && current.frames.length) {
                    const { arrows, progress } = slideProgress(current, Date.now() - clockOffset.current);
                    showArrows = arrows;
                    display = current.frames[Math.min(current.frames.length - 1, Math.floor(progress * current.frames.length))]!;
                }
                for (const floe of floes) floe.group.position.y = reducedMotion.matches ? 0 : Math.sin(timestamp / 900 + floe.phase) * .08;
                if (!reducedMotion.matches) waterTexture.offset.set(timestamp / 90000, timestamp / 140000);
                for (const [id, piece] of pieces) {
                    const p = display[id], move = current.moves[id];
                    const length = move ? Math.hypot(move.x, move.z) * GLIDE_PER_POWER : 0;
                    piece.arrow.visible = showArrows && !!p?.alive && length > .1;
                    if (!piece.arrow.visible || !p || !move) continue;
                    // Arrows start at the penguin's edge and end where it would stop on open ice.
                    piece.arrow.position.set(p.x, 0, p.z);
                    piece.arrow.rotation.y = Math.atan2(move.x, move.z);
                    const shaftLength = Math.max(.1, length - .35);
                    piece.shaft.scale.z = shaftLength; piece.shaft.position.z = .5 + shaftLength / 2;
                    piece.outline.scale.z = shaftLength + .2; piece.outline.position.z = .5 + shaftLength / 2;
                    piece.head.position.z = .5 + shaftLength + .2;
                }

                for (const [id, piece] of pieces) {
                    const p = display[id];
                    piece.group.visible = !!p?.alive;
                    if (!p?.alive) continue;
                    piece.group.position.set(p.x, 0, p.z);
                    // Every penguin faces the middle of the rink.
                    if (Math.hypot(p.x, p.z) > .35) {
                        const target = Math.atan2(-p.x, -p.z);
                        piece.heading = piece.heading === undefined ? target : piece.heading + wrapAngle(target - piece.heading) * (1 - Math.exp(-10 * elapsed));
                    }
                    piece.group.rotation.y = piece.heading ?? 0;
                    const proximity = edgeProximity(p.x, p.z, current.radius);
                    let spread = .2 + .9 * proximity;
                    if (!reducedMotion.matches) {
                        piece.phase += elapsed * 2 * Math.PI * wingFlapsPerSecond(p.x, p.z, current.radius);
                        spread += .45 * Math.sin(piece.phase) * (.5 + proximity);
                    }
                    piece.wings[0]!.rotation.z = -spread;
                    piece.wings[1]!.rotation.z = spread;
                }

                // Third-person chase camera behind your own penguin, looking toward the middle of the rink.
                const own = display[playerId];
                const ownPiece = pieces.get(playerId);
                if (own?.alive && ownPiece?.heading !== undefined) {
                    cameraHeading = cameraHeading === undefined ? ownPiece.heading : cameraHeading + wrapAngle(ownPiece.heading - cameraHeading) * (1 - Math.exp(-3.5 * elapsed));
                    const fx = Math.sin(cameraHeading), fz = Math.cos(cameraHeading);
                    cameraTarget.set(own.x - fx * CAMERA_BACK, CAMERA_HEIGHT, own.z - fz * CAMERA_BACK);
                    lookTarget.set(own.x + fx * CAMERA_AHEAD, .8, own.z + fz * CAMERA_AHEAD);
                } else {
                    cameraTarget.set(0, current.radius * 2.4, current.radius * 2.9); lookTarget.set(0, 0, 0);
                }
                const follow = cameraReady ? 1 - Math.exp(-6 * elapsed) : 1;
                cameraReady = true;
                camera.position.lerp(cameraTarget, follow);
                look.lerp(lookTarget, follow);
                camera.lookAt(look);
                camera.updateMatrixWorld();
                camera.getWorldDirection(direction);
                const flat = Math.hypot(direction.x, direction.z) || 1;
                view.current = { x: direction.x / flat, z: direction.z / flat };

                if (own && sling.current) {
                    const point = new THREE.Vector3(own.x, .7, own.z).project(camera);
                    sling.current.style.left = `${(point.x + 1) * 50}%`;
                    sling.current.style.top = `${(1 - point.y) * 50}%`;
                }
                renderer.render(scene, camera);
                animation = requestAnimationFrame(draw);
            };
            animation = requestAnimationFrame(draw);
            cleanup = () => {
                cancelAnimationFrame(animation); observer.disconnect();
                clearInterval(skyTimer);
                geometries.forEach((g) => { g.dispose(); }); materials.forEach((m) => { m.dispose(); }); extras.forEach((m) => { m.dispose(); });
                markers.forEach((disposeMarker) => { disposeMarker(); });
                waterTexture.dispose(); iceTexture.dispose();
                renderer.dispose(); renderer.domElement.remove();
            };
        }).catch((caught: unknown) => { if (!disposed) setError(caught instanceof Error ? caught.message : '3D rendering is unavailable.'); });
        return () => { disposed = true; cleanup?.(); };
    }, [round.id, playerId, avatarKey]);

    if (!mine) return <p>This contest is underway. You can play in the next game.</p>;
    const lock = (vector: Vector): void => { if (canAim) send({ turn: data.turn, ...aimToWorld(view.current, vector) }); };
    const power = Math.hypot(aim.x, aim.z);
    const aiming = data.phase === 'slide' && slideProgress(data, time - hostClockOffset).arrows;
    return <section className="ice-arena">
        <div className="ice-status">
            <strong>ROUND {data.turn + 1}</strong>
            <strong>{data.phase === 'aim' ? `${Math.max(0, Math.ceil((data.deadline - (time - hostClockOffset)) / 1000))}s` : data.phase === 'slide' ? aiming ? 'READY…' : 'SLIDE!' : 'FINISHED'}</strong>
            <strong>{data.phase === 'slide' ? data.contenders.length : data.order.filter((id) => data.players[id]!.alive).length} LEFT</strong>
        </div>
        <p>Pull back like a slingshot: drag away from where you want to go, then release to lock in. Everyone slides when the 15-second countdown ends, or as soon as every player has locked in. No move means stay still.</p>
        {error && <p className="notice error" role="alert">Could not render the arena: {error}</p>}
        <div className="ice-stage" ref={mount} role="img" aria-label="3D ice rink seen from behind your penguin"
            onPointerDown={(event) => {
                if (!canAim) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            }}
            onPointerMove={(event) => {
                if (drag.current?.id !== event.pointerId) return;
                setAim(pullToAim(event.clientX - drag.current.x, event.clientY - drag.current.y));
            }}
            onPointerUp={(event) => {
                const start = drag.current;
                if (start?.id !== event.pointerId) return;
                drag.current = null;
                const vector = pullToAim(event.clientX - start.x, event.clientY - start.y);
                setAim(vector); lock(vector);
            }}
            onPointerCancel={() => { drag.current = null; setAim({ x: 0, z: 0 }); }}>
            {canAim && <span className="ice-drag-label">PULL BACK &amp; RELEASE</span>}
            {canAim && power > .05 && <span ref={sling} className="ice-sling">
                <span className="ice-aim" style={{ transform: `translateY(-50%) rotate(${Math.atan2(-aim.z, aim.x)}rad)`, width: `${Math.max(20, power * 90)}px` }} />
                <span className="ice-pull" style={{ transform: `translateY(-50%) rotate(${Math.atan2(aim.z, -aim.x)}rad)`, width: `${Math.max(12, power * 70)}px` }} />
            </span>}
        </div>
        {canAim && <div className="ice-controls"><ArcadeJoystick label="Launch direction joystick" onChange={({ x, y }) => {
            if (x || y) setAim(joystickAim(x, y));
        }} /><button type="button" onPointerDown={(event) => { event.preventDefault(); lock(aim); }} onClick={(event) => { if (event.detail === 0) lock(aim); }}>Lock move</button></div>}
        <div className="ice-roster">{data.order.map((id, index) => <span key={id}>
            <AvatarPortrait avatarId={players?.find((player) => player.id === id)?.avatarId ?? null} />{id === playerId ? 'You' : players?.find((p) => p.id === id)?.name ?? `Penguin ${index + 1}`}
            {' · '}{data.phase === 'slide' ? data.contenders.includes(id) ? aiming ? 'aiming' : 'sliding' : 'out'
                : data.players[id]!.alive ? Object.hasOwn(data.moves, id) ? 'ready' : 'on ice' : 'out'}
        </span>)}</div>
        {data.phase === 'finished' ? <p role="status">{data.winners.length > 1
            ? data.winners.includes(playerId) ? 'Your penguin tied for the win!' : 'The match ended in a tie.'
            : data.winners.includes(playerId) ? 'Your penguin wins!' : 'The match is over.'}</p>
            : data.phase === 'slide' ? <p role="status">{aiming ? 'Every arrow shows where a penguin is launching…' : 'All penguins slide together!'}</p>
                : !mine.alive ? <p role="status">Your penguin fell off. Watch the others!</p>
                    : locked ? <p role="status">Move locked! Waiting for the other penguins or the countdown.</p>
                        : <div className="ice-keyboard">
                            <p>Power: {Math.round(power * 100)}%. Keyboard alternative:</p>
                            <label>Launch left / right <input type="range" min="-1" max="1" step=".1" value={aim.x} onChange={(event) => { setAim(limitAim({ x: Number(event.target.value), z: aim.z })); }} /></label>
                            <label>Launch back / forward <input type="range" min="-1" max="1" step=".1" value={aim.z} onChange={(event) => { setAim(limitAim({ x: aim.x, z: Number(event.target.value) })); }} /></label>
                        </div>}
    </section>;
}
