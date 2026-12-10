import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { elfEscape, formatMazeTime, type ElfEscapeState } from './elfEscape';
import { caughtByElfAt, createElfMazes, elfPosition, ELF_STEP_MS, MAZE_RADIUS, mazeDirections, mazeNeighbour, mazePoint, mazeRoute, moveMazePlayer, normalizeMazeInput, type ElfMaze } from './elfMaze';
import { startPreview, tickPreview } from './preview';
import type { Round } from './types';

const state = (round: Round): ElfEscapeState => round.data as ElfEscapeState;
const tinyMaze = (): ElfMaze => ({ size: 5, walls: [0, 1, 2, 3, 4, 5, 9, 10, 14, 15, 19, 20, 21, 22, 23, 24], start: 6, exit: 8, patrols: [] });
function useTinyMazes(round: Round): void {
    const data = state(round);
    data.mazes = [tinyMaze(), tinyMaze(), tinyMaze()];
    for (const runner of Object.values(data.runners)) runner.position = mazePoint(data.mazes[0]!, 6);
}
const action = (sequence: number, stage = 0, catches = 0, input = { x: 1, z: 0 }): object => ({ sequence, stage, catches, input });
afterEach(() => { vi.useRealTimers(); });

describe('Elf Escape', () => {
    it('generates reproducible, connected mazes with traversable patrol loops', () => {
        for (let seed = 0; seed < 12; seed++) {
            const mazes = createElfMazes(seed);
            expect(mazes.map((maze) => maze.size)).toEqual([11, 17, 23]);
            expect(mazes.map((maze) => maze.patrols.length)).toEqual([0, 3, 7]);
            for (const maze of mazes) {
                for (let cell = 0; cell < maze.size ** 2; cell++) if (!maze.walls.includes(cell)) expect(mazeRoute(maze, maze.start, cell).at(-1)).toBe(cell);
                for (const patrol of maze.patrols) patrol.forEach((cell, i) => {
                    expect(maze.walls).not.toContain(cell);
                    expect(mazeDirections.some((direction) => mazeNeighbour(maze, cell, direction) === patrol[(i + 1) % patrol.length])).toBe(true);
                });
            }
        }
        expect(createElfMazes(42)).toEqual(createElfMazes(42));
    });

    it('moves continuously, preserves analog speed, normalizes diagonals and slides around walls without tunneling', () => {
        const maze = tinyMaze();
        expect(moveMazePlayer(maze, { x: 1, z: 1 }, { x: 1, z: 0 }, .1).x).toBeCloseTo(1.35);
        expect(moveMazePlayer(maze, { x: 1, z: 1 }, { x: .5, z: 0 }, .1).x).toBeCloseTo(1.175);
        expect(normalizeMazeInput({ x: 1, z: 1 }).x).toBeCloseTo(Math.SQRT1_2);
        const slid = moveMazePlayer(maze, { x: 1, z: 1 }, { x: 1, z: -1 }, .4);
        expect(slid.x).toBeGreaterThan(1.5);
        expect(slid.z).toBeGreaterThanOrEqual(.5 + MAZE_RADIUS - .001);
        expect(moveMazePlayer(maze, { x: 1, z: 1 }, { x: 0, z: -1 }, 3).z).toBeGreaterThanOrEqual(.5 + MAZE_RADIUS - .001);
    });

    it('validates input and advances authoritative positions with a timeout', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        let round = elfEscape.createRound(['one', 'two']); useTinyMazes(round);
        expect(elfEscape.play(round, 'one', action(0))).toBeNull();
        vi.setSystemTime(3_000);
        expect(elfEscape.play(round, 'spectator', action(0))).toBeNull();
        expect(elfEscape.play(round, 'one', action(0, 1))).toBeNull();
        expect(elfEscape.play(round, 'one', action(0, 0, 0, { x: Infinity, z: 0 }))).toBeNull();
        round = elfEscape.play(round, 'one', action(0))!.round;
        expect(elfEscape.play(round, 'one', action(0))).toBeNull();
        vi.advanceTimersByTime(100);
        round = elfEscape.tick!(round, Date.now())!.round;
        expect(state(round).runners['one']!.position.x).toBeCloseTo(1.35);
        vi.advanceTimersByTime(1000);
        round = elfEscape.tick!(round, Date.now())!.round;
        expect(state(round).runners['one']!.position.x).toBeCloseTo(1.875);
        expect(state(round).runners['two']!.position).toEqual({ x: 1, z: 1 });
    });

    it('detects moving elves crossing a moving runner and respects safe periods', () => {
        const maze = tinyMaze(); maze.patrols = [[11, 12, 13, 18, 17, 16]];
        expect(elfPosition(maze, maze.patrols[0]!, ELF_STEP_MS / 2)).toEqual({ x: 1.5, z: 2 });
        expect(caughtByElfAt(maze, { x: 2, z: 2 }, { x: 2, z: 2 }, 0, 3 * ELF_STEP_MS)).toBe(true);
        expect(caughtByElfAt(maze, { x: 1, z: 1 }, { x: 1, z: 1 }, 0, 3 * ELF_STEP_MS)).toBe(false);
        vi.useFakeTimers(); vi.setSystemTime(0);
        let round = elfEscape.createRound(['one', 'two']); useTinyMazes(round);
        state(round).mazes[1]!.patrols = maze.patrols;
        Object.assign(state(round).runners['one']!, { stage: 1, position: { x: 2, z: 2 }, splits: [700], safeUntil: 3_000, checkedAt: 3_000 });
        vi.setSystemTime(5_200); round = elfEscape.tick!(round, Date.now())!.round;
        expect(state(round).runners['one']).toMatchObject({ stage: 1, position: { x: 1, z: 1 }, splits: [700], catches: 1, safeUntil: 7_000 });
    });

    it('finishes all stages and ranks runners by total time', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        let round = elfEscape.createRound(['one', 'two']); useTinyMazes(round);
        let placements;
        for (const id of ['one', 'two']) {
            for (let i = 0; i < 100 && state(round).runners[id]!.finishMs === null; i++) {
                vi.setSystemTime(3_000 + (id === 'one' ? 0 : 6_000) + i * 100);
                const runner = state(round).runners[id]!;
                const played = elfEscape.play(round, id, action(i, runner.stage, runner.catches));
                if (played) { round = played.round; placements = played.placements; }
            }
            expect(state(round).runners[id]!.stage).toBe(3);
            expect(state(round).runners[id]!.splits.reduce((a, b) => a + b, 0)).toBe(state(round).runners[id]!.finishMs);
        }
        expect(placements).toEqual([[['one']], [['two']]]);
        expect(formatMazeTime(1_005)).toBe('1.01s');
    });

    it('renders the private maze and accessible joystick', () => {
        const round = elfEscape.createRound(['one', 'two']);
        const html = renderToStaticMarkup(<elfEscape.PlayerView round={round} playerId="one" send={vi.fn()} />);
        expect(html).toContain('Your private 3D maze');
        expect(html).toContain('Maze movement joystick');
        expect(html).toContain('WASD');
        expect(html).toContain('View full maze');
        expect(renderToStaticMarkup(<elfEscape.PlayerView round={round} playerId="spectator" send={vi.fn()} />)).toContain('join the next game');
    });

    it('runs computer racers through generated mazes', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        let preview = startPreview('elf-escape');
        state(preview.round!).mazes = createElfMazes(42);
        for (let tick = 0; tick < 20_000 && state(preview.round!).previewBots.some((id) => state(preview.round!).runners[id]!.finishMs === null); tick++) {
            vi.setSystemTime(3_000 + tick * 50);
            preview = tickPreview(preview, Date.now());
        }
        for (const id of state(preview.round!).previewBots) expect(state(preview.round!).runners[id]!.stage).toBe(3);
    });
});
