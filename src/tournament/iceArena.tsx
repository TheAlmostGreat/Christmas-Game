import { useEffect, useRef, useState } from 'react';
import { iceState, SLIDE_MS, type IceState, type Vector } from './iceBump';
import { aimToWorld, edgeProximity, limitAim, pullToAim, wingFlapsPerSecond, wrapAngle } from './iceMath';
import type { PlayerGameProps } from './types';
import '../styles/ice-arena.css';

const COLORS = ['#D7263D', '#1F7A4D', '#F2B134', '#8FD3E8'];
const CAMERA_BACK = 8.5, CAMERA_HEIGHT = 5, CAMERA_AHEAD = 4;

export function IceArena({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = iceState(round);
    const latest = useRef<IceState>(data);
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
            renderer.setClearColor(0x14233c);
            container.appendChild(renderer.domElement);
            const scene = new THREE.Scene();
            scene.fog = new THREE.Fog(0x14233c, 28, 75);
            const camera = new THREE.PerspectiveCamera(50, 1, .1, 120);
            scene.add(new THREE.HemisphereLight(0xf4f7fb, 0x6b3e26, 2.4));
            const light = new THREE.DirectionalLight(0xffffff, 1.8);
            light.position.set(-5, 10, 5); scene.add(light);
            const materials = new Map<number, import('three').Material>();
            const geometries: import('three').BufferGeometry[] = [];
            const mesh = (geometry: import('three').BufferGeometry, color: number): Mesh => {
                let material = materials.get(color);
                if (!material) { material = new THREE.MeshStandardMaterial({ color, roughness: .8, flatShading: true }); materials.set(color, material); }
                geometries.push(geometry); return new THREE.Mesh(geometry, material);
            };
            const place = (parent: Group, part: Mesh, x: number, y: number, z: number): Mesh => { part.position.set(x, y, z); parent.add(part); return part; };

            const rink = mesh(new THREE.CylinderGeometry(1, 1, .45, 64), 0x8fd3e8);
            rink.position.y = -.25; scene.add(rink);

            // Backdrop: dark water with drifting ice floes, igloos and pines, all well outside the camera path.
            const water = mesh(new THREE.CircleGeometry(90, 40), 0x1b3556);
            water.rotation.x = -Math.PI / 2; water.position.y = -.3; scene.add(water);
            const floes: { group: Group; baseY: number; phase: number }[] = [];
            for (let i = 0; i < 16; i++) {
                const angle = i * 2.399, distance = 14 + ((i * 5) % 8) * 2, size = 2.6 + (i % 3) * .7;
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

            const pieces = new Map<string, { group: Group; wings: Group[]; phase: number; heading: number | undefined }>();
            for (const [index, id] of latest.current.order.entries()) {
                const group = new THREE.Group();
                const wings: Group[] = [];
                const color = Number.parseInt(COLORS[index]!.slice(1), 16);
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
                scene.add(group); pieces.set(id, { group, wings, phase: index * Math.PI / 2, heading: undefined });
            }

            const resize = (): void => {
                const width = container.clientWidth, height = container.clientHeight;
                if (!width || !height) return;
                renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
            };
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
                if (current.phase === 'slide' && current.frames.length) {
                    const progress = Math.max(0, Math.min(1, 1 - (current.deadline - (Date.now() - clockOffset.current)) / SLIDE_MS));
                    display = current.frames[Math.min(current.frames.length - 1, Math.floor(progress * current.frames.length))]!;
                }
                for (const floe of floes) floe.group.position.y = reducedMotion.matches ? 0 : Math.sin(timestamp / 900 + floe.phase) * .08;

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
                    cameraTarget.set(0, 13, 16); lookTarget.set(0, 0, 0);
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
                geometries.forEach((g) => { g.dispose(); }); materials.forEach((m) => { m.dispose(); });
                renderer.dispose(); renderer.domElement.remove();
            };
        }).catch((caught: unknown) => { if (!disposed) setError(caught instanceof Error ? caught.message : '3D rendering is unavailable.'); });
        return () => { disposed = true; cleanup?.(); };
    }, [round.id, playerId]);

    if (!mine) return <p>This contest is underway. You can play in the next game.</p>;
    const lock = (vector: Vector): void => { if (canAim) send({ turn: data.turn, ...aimToWorld(view.current, vector) }); };
    const power = Math.hypot(aim.x, aim.z);
    return <section className="ice-arena">
        <div className="ice-status">
            <strong>ROUND {data.turn + 1}</strong>
            <strong>{data.phase === 'aim' ? `${Math.max(0, Math.ceil((data.deadline - (time - hostClockOffset)) / 1000))}s` : data.phase === 'slide' ? 'SLIDE!' : 'FINISHED'}</strong>
            <strong>{data.phase === 'slide' ? data.contenders.length : data.order.filter((id) => data.players[id]!.alive).length} LEFT</strong>
        </div>
        <p>Pull back like a slingshot: drag away from where you want to go, then release to lock in. Everyone slides when the 15-second countdown ends. No move means stay still.</p>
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
        <div className="ice-roster">{data.order.map((id, index) => <span key={id}>
            <i style={{ background: COLORS[index] }} />{id === playerId ? 'You' : players?.find((p) => p.id === id)?.name ?? `Penguin ${index + 1}`}
            {' · '}{data.phase === 'slide' ? data.contenders.includes(id) ? 'sliding' : 'out'
                : data.players[id]!.alive ? Object.hasOwn(data.moves, id) ? 'ready' : 'on ice' : 'out'}
        </span>)}</div>
        {data.phase === 'finished' ? <p role="status">{data.winners.length > 1
            ? data.winners.includes(playerId) ? 'Your penguin tied for the win!' : 'The match ended in a tie.'
            : data.winners.includes(playerId) ? 'Your penguin wins!' : 'The match is over.'}</p>
            : data.phase === 'slide' ? <p role="status">All penguins slide together!</p>
                : !mine.alive ? <p role="status">Your penguin fell off. Watch the others!</p>
                    : locked ? <p role="status">Move locked! Waiting for the countdown.</p>
                        : <div className="ice-keyboard">
                            <p>Power: {Math.round(power * 100)}%. Keyboard alternative:</p>
                            <label>Launch left / right <input type="range" min="-1" max="1" step=".1" value={aim.x} onChange={(event) => { setAim(limitAim({ x: Number(event.target.value), z: aim.z })); }} /></label>
                            <label>Launch back / forward <input type="range" min="-1" max="1" step=".1" value={aim.z} onChange={(event) => { setAim(limitAim({ x: aim.x, z: Number(event.target.value) })); }} /></label>
                            <button onClick={() => { lock(aim); }}>Lock move</button>
                        </div>}
    </section>;
}
