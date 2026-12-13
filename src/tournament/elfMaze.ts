export type MazeDirection = 'up' | 'right' | 'down' | 'left';
export interface ElfMaze { size: number; walls: number[]; start: number; exit: number; patrols: number[][] }
export interface MazePoint { x: number; z: number }
export const MAZE_RUNNER_RADIUS = .41;
export const MAZE_SPEED = 4;
export const MAZE_INPUT_LEASE_MS = 350;
export const MAZE_STEP_MS = 180;
export const ELF_STEP_MS = 500;
export const ELF_PAUSE_MS = 700;
export const ELF_SIGHT_RADIUS = 3;
export const MAZE_COUNTDOWN_MS = 5_000;
export const MAZE_SAFE_MS = 1_800;
export const mazeDirections: MazeDirection[] = ['up', 'right', 'down', 'left'];

export function mazePoint(maze: ElfMaze, cell: number): MazePoint {
    return { x: cell % maze.size, z: Math.floor(cell / maze.size) };
}

export function mazeNeighbour(maze: ElfMaze, cell: number, direction: MazeDirection): number | null {
    const { x, z } = mazePoint(maze, cell);
    const nx = x + (direction === 'right' ? 1 : direction === 'left' ? -1 : 0);
    const nz = z + (direction === 'down' ? 1 : direction === 'up' ? -1 : 0);
    return nx < 0 || nz < 0 || nx >= maze.size || nz >= maze.size ? null : nz * maze.size + nx;
}

/** Move in small increments so a long update cannot tunnel through a wall. */
export function moveMazePoint(maze: ElfMaze, point: MazePoint, dx: number, dz: number): MazePoint {
    const walls = new Set(maze.walls);
    const blocked = (x: number, z: number): boolean => {
        const r = MAZE_RUNNER_RADIUS;
        if (x - r < -.5 || z - r < -.5 || x + r > maze.size - .5 || z + r > maze.size - .5) return true;
        for (let row = Math.floor(z - r + .5); row <= Math.floor(z + r + .5); row++) {
            for (let col = Math.floor(x - r + .5); col <= Math.floor(x + r + .5); col++) {
                if (walls.has(row * maze.size + col)) return true;
            }
        }
        return false;
    };
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dz)) / .08));
    let { x, z } = point;
    for (let i = 0; i < steps; i++) {
        if (!blocked(x + dx / steps, z)) x += dx / steps;
        if (!blocked(x, z + dz / steps)) z += dz / steps;
    }
    return { x, z };
}

export function mazeRoute(maze: ElfMaze, start: number, exit: number): number[] {
    const blocked = new Set(maze.walls), parents = new Map<number, number>();
    const queue = [start]; parents.set(start, start);
    for (const cell of queue) {
        if (cell === exit) {
            const route = [cell];
            while (route[0] !== start) route.unshift(parents.get(route[0]!)!);
            return route;
        }
        for (const direction of mazeDirections) {
            const next = mazeNeighbour(maze, cell, direction);
            if (next === null || blocked.has(next) || parents.has(next)) continue;
            parents.set(next, cell); queue.push(next);
        }
    }
    throw new Error('The maze has no route to its exit.');
}

export function createElfMazes(seed: number): ElfMaze[] {
    let value = seed >>> 0;
    const random = (): number => {
        value = (Math.imul(value, 1664525) + 1013904223) >>> 0;
        return value / 4294967296;
    };
    return [11, 17, 23].map((size, stage) => {
        const start = size + 1, open = new Set([start]), stack = [start];
        while (stack.length) {
            const cell = stack.at(-1)!, x = cell % size, z = Math.floor(cell / size);
            const options = [[x, z - 2], [x + 2, z], [x, z + 2], [x - 2, z]]
                .filter(([nx, nz]) => nx! > 0 && nz! > 0 && nx! < size - 1 && nz! < size - 1 && !open.has(nz! * size + nx!));
            if (!options.length) { stack.pop(); continue; }
            const [nx, nz] = options[Math.floor(random() * options.length)]!;
            const next = nz! * size + nx!;
            open.add((cell + next) / 2); open.add(next); stack.push(next);
        }
        const maze: ElfMaze = { size, start, exit: start, walls: Array.from({ length: size * size }, (_, i) => i).filter((i) => !open.has(i)), patrols: [] };
        const distances = new Map([[start, 0]]), queue = [start];
        for (const cell of queue) for (const direction of mazeDirections) {
            const next = mazeNeighbour(maze, cell, direction);
            if (next === null || !open.has(next) || distances.has(next)) continue;
            distances.set(next, distances.get(cell)! + 1); queue.push(next);
        }
        maze.exit = queue.at(-1)!;
        const bridges = maze.walls.flatMap((cell) => {
            const { x, z } = mazePoint(maze, cell);
            if (x <= 1 || z <= 1 || x >= size - 2 || z >= size - 2) return [];
            const neighbours = mazeDirections.map((direction) => mazeNeighbour(maze, cell, direction)!)
                .filter((next) => open.has(next) && next !== maze.exit && distances.get(next)! > 4);
            const separation = Math.abs(neighbours[0]! - neighbours[1]!);
            return neighbours.length === 2 && (separation === 2 || separation === 2 * size) ? [{ cell, neighbours }] : [];
        });
        for (let guard = 0; guard < [0, 3, 7][stage]!; guard++) {
            const bridge = bridges.splice(Math.floor(random() * bridges.length), 1)[0];
            if (!bridge) throw new Error('The maze cannot provide enough safe elf patrol loops.');
            // A loop gives runners a way around a patrol, rather than trapping them in a dead end.
            const route = mazeRoute(maze, bridge.neighbours[0]!, bridge.neighbours[1]!);
            maze.patrols.push(guard % 3 === 1 ? [bridge.cell] : [...route, bridge.cell]);
            open.add(bridge.cell);
            maze.walls = maze.walls.filter((cell) => cell !== bridge.cell);
            for (let i = bridges.length - 1; i >= 0; i--) {
                if (mazeDirections.some((direction) => mazeNeighbour(maze, bridge.cell, direction) === bridges[i]!.cell)) bridges.splice(i, 1);
            }
        }
        distances.clear(); distances.set(start, 0); queue.length = 0; queue.push(start);
        for (const cell of queue) for (const direction of mazeDirections) {
            const next = mazeNeighbour(maze, cell, direction);
            if (next === null || !open.has(next) || distances.has(next)) continue;
            distances.set(next, distances.get(cell)! + 1); queue.push(next);
        }
        const patrolled = new Set(maze.patrols.flat());
        const stationary = new Set(maze.patrols.filter((patrol) => patrol.length === 1).flat());
        const accessible = new Set([start]), safeQueue = [start];
        for (const cell of safeQueue) for (const direction of mazeDirections) {
            const next = mazeNeighbour(maze, cell, direction);
            if (next === null || !open.has(next) || stationary.has(next) || accessible.has(next)) continue;
            accessible.add(next); safeQueue.push(next);
        }
        const reachableWithout = new Map<number, Set<number>>();
        for (const cell of patrolled) {
            const reachable = new Set([start]), pending = [start];
            for (const current of pending) for (const direction of mazeDirections) {
                const next = mazeNeighbour(maze, current, direction);
                if (next === null || next === cell || !open.has(next) || reachable.has(next)) continue;
                reachable.add(next); pending.push(next);
            }
            reachableWithout.set(cell, reachable);
        }
        const safePatrol = (patrol: number[], cell: number): boolean =>
            patrol.length > 1 && patrol.every((guardCell) => reachableWithout.get(guardCell)!.has(cell));
        const candidate = (cell: number): boolean => accessible.has(cell) && !patrolled.has(cell);
        maze.exit = queue.findLast((cell) => candidate(cell) && distances.get(cell)! > 10
            && maze.patrols.some((patrol) => safePatrol(patrol, cell))) ?? queue.findLast(candidate)!;
        maze.patrols = maze.patrols.map((patrol) => {
            if (patrol.length === 1 || safePatrol(patrol, maze.exit)) return patrol;
            const bridge = patrol.at(-1)!;
            return [[bridge, patrol[0]!], [bridge, patrol.at(-2)!]].find((pair) => safePatrol(pair, maze.exit)) ?? [bridge];
        });
        return maze;
    });
}

export function elfPose(maze: ElfMaze, patrol: number[], elapsed: number): { position: MazePoint; facing: number } {
    const time = Math.max(0, elapsed);
    if (patrol.length === 1) return { position: mazePoint(maze, patrol[0]!), facing: time / 1800 };
    const durations = patrol.map((cell, i) => {
        const prev = mazePoint(maze, patrol[(i + patrol.length - 1) % patrol.length]!);
        const at = mazePoint(maze, cell), next = mazePoint(maze, patrol[(i + 1) % patrol.length]!);
        return ELF_STEP_MS + ((at.x - prev.x !== next.x - at.x || at.z - prev.z !== next.z - at.z) ? ELF_PAUSE_MS : 0);
    });
    let remaining = time % durations.reduce((sum, duration) => sum + duration, 0), index = 0;
    while (remaining >= durations[index]!) { remaining -= durations[index]!; index++; }
    const from = mazePoint(maze, patrol[index]!), to = mazePoint(maze, patrol[(index + 1) % patrol.length]!);
    const facing = Math.atan2(to.x - from.x, to.z - from.z), pause = durations[index]! - ELF_STEP_MS;
    if (remaining < pause) return { position: from, facing: facing + Math.sin(remaining / pause * Math.PI * 2) * Math.PI / 3 };
    const fraction = (remaining - pause) / ELF_STEP_MS;
    return { position: { x: from.x + (to.x - from.x) * fraction, z: from.z + (to.z - from.z) * fraction }, facing };
}

export function elfCanSee(maze: ElfMaze, guard: MazePoint, facing: number, runner: MazePoint): boolean {
    const dx = runner.x - guard.x, dz = runner.z - guard.z, distance = Math.hypot(dx, dz);
    if (distance > ELF_SIGHT_RADIUS) return false;
    if (distance > .01 && (dx * Math.sin(facing) + dz * Math.cos(facing)) / distance < Math.SQRT1_2) return false;
    const walls = new Set(maze.walls), steps = Math.ceil(distance / .04);
    for (let i = 1; i < steps; i++) {
        const x = Math.round(guard.x + dx * i / steps), z = Math.round(guard.z + dz * i / steps);
        if (walls.has(z * maze.size + x)) return false;
    }
    return true;
}
