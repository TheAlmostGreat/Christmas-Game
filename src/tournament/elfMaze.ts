export type MazeDirection = 'up' | 'right' | 'down' | 'left';
export interface ElfMaze { size: number; walls: number[]; start: number; exit: number; patrols: number[][] }
export interface MazePoint { x: number; z: number }
export const ELF_STEP_MS = 1_100;
export const MAZE_COUNTDOWN_MS = 3_000;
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
            maze.patrols.push([...route, bridge.cell]);
            open.add(bridge.cell);
            maze.walls = maze.walls.filter((cell) => cell !== bridge.cell);
        }
        distances.clear(); distances.set(start, 0); queue.length = 0; queue.push(start);
        for (const cell of queue) for (const direction of mazeDirections) {
            const next = mazeNeighbour(maze, cell, direction);
            if (next === null || !open.has(next) || distances.has(next)) continue;
            distances.set(next, distances.get(cell)! + 1); queue.push(next);
        }
        const patrolled = new Set(maze.patrols.flat());
        maze.exit = queue.findLast((cell) => !patrolled.has(cell))!;
        return maze;
    });
}

export function elfPosition(maze: ElfMaze, patrol: number[], elapsed: number): MazePoint {
    const step = Math.max(0, elapsed) / ELF_STEP_MS, index = Math.floor(step);
    const from = mazePoint(maze, patrol[index % patrol.length]!);
    const to = mazePoint(maze, patrol[(index + 1) % patrol.length]!);
    const fraction = step - index;
    return { x: from.x + (to.x - from.x) * fraction, z: from.z + (to.z - from.z) * fraction };
}

function distanceToSegment(point: MazePoint, from: MazePoint, to: MazePoint): number {
    const dx = to.x - from.x, dz = to.z - from.z, length = dx * dx + dz * dz;
    const t = length ? Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.z - from.z) * dz) / length)) : 0;
    return Math.hypot(point.x - from.x - dx * t, point.z - from.z - dz * t);
}

export const MAZE_SPEED = 3.5;
export const MAZE_RADIUS = .22;

export function normalizeMazeInput(input: MazePoint): MazePoint {
    const length = Math.hypot(input.x, input.z);
    if (!Number.isFinite(length) || !length) return { x: 0, z: 0 };
    const scale = 1 / Math.max(1, length);
    return { x: input.x * scale, z: input.z * scale };
}

export function mazeCell(maze: ElfMaze, point: MazePoint): number {
    const x = Math.max(0, Math.min(maze.size - 1, Math.floor(point.x + .5)));
    const z = Math.max(0, Math.min(maze.size - 1, Math.floor(point.z + .5)));
    return z * maze.size + x;
}

export function moveMazePlayer(maze: ElfMaze, position: MazePoint, input: MazePoint, seconds: number): MazePoint {
    const direction = normalizeMazeInput(input);
    const distance = Math.max(0, Number.isFinite(seconds) ? seconds : 0) * MAZE_SPEED;
    const steps = Math.max(1, Math.ceil(distance / .08));
    const walls = new Set(maze.walls);
    const blocked = (point: MazePoint): boolean => {
        if (point.x - MAZE_RADIUS < -.5 || point.z - MAZE_RADIUS < -.5 ||
            point.x + MAZE_RADIUS > maze.size - .5 || point.z + MAZE_RADIUS > maze.size - .5) return true;
        for (let z = Math.floor(point.z - MAZE_RADIUS + .5); z <= Math.floor(point.z + MAZE_RADIUS + .5); z++) {
            for (let x = Math.floor(point.x - MAZE_RADIUS + .5); x <= Math.floor(point.x + MAZE_RADIUS + .5); x++) {
                if (!walls.has(z * maze.size + x)) continue;
                const dx = Math.max(Math.abs(point.x - x) - .5, 0), dz = Math.max(Math.abs(point.z - z) - .5, 0);
                if (dx * dx + dz * dz < MAZE_RADIUS * MAZE_RADIUS) return true;
            }
        }
        return false;
    };
    let next = { ...position };
    for (let i = 0; i < steps; i++) {
        const x = { x: next.x + direction.x * distance / steps, z: next.z };
        if (!blocked(x)) next = x;
        const z = { x: next.x, z: next.z + direction.z * distance / steps };
        if (!blocked(z)) next = z;
    }
    return next;
}

export function caughtByElfAt(maze: ElfMaze, from: MazePoint, to: MazePoint, fromElapsed: number, toElapsed: number): boolean {
    return maze.patrols.some((patrol) => {
        const end = Math.max(0, toElapsed), start = Math.max(0, fromElapsed, end - patrol.length * ELF_STEP_MS);
        let time = start;
        do {
            const until = Math.min(end, (Math.floor(time / ELF_STEP_MS) + 1) * ELF_STEP_MS);
            const duration = Math.max(1, end - start);
            const playerAt = (t: number): MazePoint => ({ x: from.x + (to.x - from.x) * (t - start) / duration, z: from.z + (to.z - from.z) * (t - start) / duration });
            const a = elfPosition(maze, patrol, time), b = elfPosition(maze, patrol, until), p = playerAt(time), q = playerAt(until);
            if (distanceToSegment({ x: 0, z: 0 }, { x: a.x - p.x, z: a.z - p.z }, { x: b.x - q.x, z: b.z - q.z }) < .55) return true;
            time = until;
        } while (time < end);
        return false;
    });
}
