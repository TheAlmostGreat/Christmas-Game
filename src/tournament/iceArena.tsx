import { useEffect, useRef, useState } from 'react';
import { iceState, SLIDE_MS, type IceState, type Vector } from './iceBump';
import type { PlayerGameProps } from './types';
import '../styles/ice-arena.css';

const COLORS = ['#D7263D', '#1F7A4D', '#F2B134', '#8FD3E8'];

export function wingFlapsPerSecond(x: number, z: number, radius: number): number {
    const proximity = Math.min(1, Math.hypot(x, z) / radius);
    return .8 + 4.2 * proximity * proximity;
}

export function IceArena({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = iceState(round);
    const latest = useRef<IceState>(data);
    const clockOffset = useRef(hostClockOffset);
    const mount = useRef<HTMLDivElement>(null);
    const arrow = useRef<HTMLSpanElement>(null);
    const drag = useRef<{ id: number; x: number; y: number } | null>(null);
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
            const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            renderer.setClearColor(0x14233c);
            container.appendChild(renderer.domElement);
            const scene = new THREE.Scene();
            const camera = new THREE.PerspectiveCamera(36, 1, .1, 100);
            camera.position.set(0, 12, 14); camera.lookAt(0, 0, 0);
            scene.add(new THREE.HemisphereLight(0xf4f7fb, 0x6b3e26, 2.4));
            const light = new THREE.DirectionalLight(0xffffff, 1.8);
            light.position.set(-5, 10, 5); scene.add(light);
            const materials: import('three').Material[] = [];
            const geometries: import('three').BufferGeometry[] = [];
            const material = (color: number): import('three').MeshStandardMaterial => {
                const m = new THREE.MeshStandardMaterial({ color, roughness: .8 }); materials.push(m); return m;
            };
            const mesh = (geometry: import('three').BufferGeometry, color: number): import('three').Mesh => {
                geometries.push(geometry); return new THREE.Mesh(geometry, material(color));
            };
            const rink = mesh(new THREE.CylinderGeometry(1, 1, .45, 64), 0x8fd3e8);
            rink.position.y = -.25; scene.add(rink);
            const pieces = new Map<string, { group: import('three').Group; wings: import('three').Group[]; phase: number }>();
            for (const [index, id] of latest.current.order.entries()) {
                const group = new THREE.Group();
                const wings: import('three').Group[] = [];
                const color = Number.parseInt(COLORS[index]!.slice(1), 16);
                const block = (width: number, height: number, depth: number, tint: number, x: number, y: number, z: number): import('three').Mesh => {
                    const part = mesh(new THREE.BoxGeometry(width, height, depth), tint);
                    part.position.set(x, y, z); group.add(part); return part;
                };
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
                    wing.position.set(side * .48, .98, 0);
                    const wingMesh = mesh(new THREE.BoxGeometry(.19, .62, .46), color);
                    wingMesh.position.y = -.31; wing.add(wingMesh); group.add(wing);
                    wings.push(wing);
                    block(.3, .15, .4, 0xf2b134, side * .22, .08, .16);
                }
                scene.add(group); pieces.set(id, { group, wings, phase: index * Math.PI / 2 });
            }
            const resize = (): void => {
                const width = container.clientWidth, height = container.clientHeight;
                if (!width || !height) return;
                renderer.setSize(width, height, false); camera.aspect = width / height; camera.updateProjectionMatrix();
            };
            const observer = new ResizeObserver(resize); observer.observe(container); resize();
            const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
            let animation = 0;
            let previousTime: number | undefined;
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
                for (const [id, piece] of pieces) {
                    const p = display[id];
                    piece.group.visible = !!p?.alive;
                    if (p?.alive) {
                        piece.group.position.set(p.x, 0, p.z);
                        if (!reducedMotion.matches) piece.phase += elapsed * 2 * Math.PI * wingFlapsPerSecond(p.x, p.z, current.radius);
                        const flap = reducedMotion.matches ? 0 : .5 * Math.sin(piece.phase);
                        piece.wings[0]!.rotation.z = -.18 - flap;
                        piece.wings[1]!.rotation.z = .18 + flap;
                    }
                }
                const own = display[playerId];
                if (own && arrow.current) {
                    const point = new THREE.Vector3(own.x, .7, own.z).project(camera);
                    arrow.current.style.left = `${(point.x + 1) * 50}%`;
                    arrow.current.style.top = `${(1 - point.y) * 50}%`;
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
    const updateAim = (x: number, y: number): Vector => {
        const length = Math.hypot(x, y), scale = length > 100 ? 100 / length : 1;
        return { x: x * scale / 100, z: y * scale / 100 };
    };
    const lock = (vector: Vector): void => { if (canAim) send({ turn: data.turn, ...vector }); };
    return <section className="ice-arena">
        <div className="ice-status">
            <strong>ROUND {data.turn + 1}</strong>
            <strong>{data.phase === 'aim' ? `${Math.max(0, Math.ceil((data.deadline - (time - hostClockOffset)) / 1000))}s` : data.phase === 'slide' ? 'SLIDE!' : 'FINISHED'}</strong>
            <strong>{data.phase === 'slide' ? data.contenders.length : data.order.filter((id) => data.players[id]!.alive).length} LEFT</strong>
        </div>
        <p>Drag across the ice to aim and set power; release to lock in. Everyone slides when the 15-second countdown ends. No move means stay still.</p>
        {error && <p className="notice error" role="alert">Could not render the arena: {error}</p>}
        <div className="ice-stage" ref={mount} role="img" aria-label="3D ice rink showing the penguins"
            onPointerDown={(event) => {
                if (!canAim) return;
                event.currentTarget.setPointerCapture(event.pointerId);
                drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
            }}
            onPointerMove={(event) => {
                if (drag.current?.id !== event.pointerId) return;
                setAim(updateAim(event.clientX - drag.current.x, event.clientY - drag.current.y));
            }}
            onPointerUp={(event) => {
                const start = drag.current;
                if (start?.id !== event.pointerId) return;
                drag.current = null;
                const vector = updateAim(event.clientX - start.x, event.clientY - start.y);
                setAim(vector); lock(vector);
            }}
            onPointerCancel={() => { drag.current = null; setAim({ x: 0, z: 0 }); }}>
            {canAim && <span className="ice-drag-label">DRAG TO LAUNCH</span>}
            {canAim && Math.hypot(aim.x, aim.z) > .05 && <span ref={arrow} className="ice-aim"
                style={{ transform: `translateY(-50%) rotate(${Math.atan2(aim.z, aim.x)}rad)`, width: `${Math.max(20, Math.hypot(aim.x, aim.z) * 90)}px` }} />}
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
                            <p>Power: {Math.round(Math.hypot(aim.x, aim.z) * 100)}%. Keyboard alternative:</p>
                            <label>Left / right <input type="range" min="-1" max="1" step=".1" value={aim.x} onChange={(event) => { setAim(updateAim(Number(event.target.value) * 100, aim.z * 100)); }} /></label>
                            <label>Up / down <input type="range" min="-1" max="1" step=".1" value={aim.z} onChange={(event) => { setAim(updateAim(aim.x * 100, Number(event.target.value) * 100)); }} /></label>
                            <button onClick={() => { lock(aim); }}>Lock move</button>
                        </div>}
    </section>;
}
