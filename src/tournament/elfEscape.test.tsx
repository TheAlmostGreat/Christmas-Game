import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { elfEscape, formatMazeTime, type ElfEscapeState } from './elfEscape';
import { caughtByElf, createElfMazes, elfPosition, ELF_STEP_MS, MAZE_STEP_MS, mazeDirections, mazeNeighbour, mazeRoute, type ElfMaze } from './elfMaze';
import { startPreview, tickPreview } from './preview';
import type { Round } from './types';

const state = (round: Round): ElfEscapeState => round.data as ElfEscapeState;
const tinyMaze = (): ElfMaze => ({ size: 5, walls: [0, 1, 2, 3, 4, 5, 9, 10, 14, 15, 19, 20, 21, 22, 23, 24], start: 6, exit: 8, patrols: [] });
function useTinyMazes(round: Round): void {
    const data = state(round);
    data.mazes = [tinyMaze(), tinyMaze(), tinyMaze()];
    for (const runner of Object.values(data.runners)) runner.cell = 6;
}

afterEach(() => { vi.useRealTimers(); });

describe('Elf Escape', () => {
    it('generates reproducible, connected, increasingly larger mazes with traversable patrol loops', () => {
        for (let seed = 0; seed < 12; seed++) {
            const mazes = createElfMazes(seed);
            expect(mazes.map((maze) => maze.size)).toEqual([11, 17, 23]);
            expect(mazes.map((maze) => maze.patrols.length)).toEqual([0, 3, 7]);
            for (const maze of mazes) {
                const route = mazeRoute(maze, maze.start, maze.exit);
                expect(route.length).toBeGreaterThan(10);
                const open = Array.from({ length: maze.size ** 2 }, (_, cell) => cell).filter((cell) => !maze.walls.includes(cell));
                for (const cell of open) expect(mazeRoute(maze, maze.start, cell).at(-1)).toBe(cell);
                for (const patrol of maze.patrols) {
                    expect(new Set(patrol).size).toBe(patrol.length);
                    expect(patrol).not.toContain(maze.start);
                    expect(patrol).not.toContain(maze.exit);
                    patrol.forEach((cell, i) => {
                        expect(maze.walls).not.toContain(cell);
                        expect(mazeDirections.some((direction) => mazeNeighbour(maze, cell, direction) === patrol[(i + 1) % patrol.length])).toBe(true);
                    });
                }
            }
        }
        expect(createElfMazes(42)).toEqual(createElfMazes(42));
        expect(createElfMazes(42)).not.toEqual(createElfMazes(43));
    });

    it('enforces countdown, participant identity, revisions, walls and movement speed', () => {
        vi.useFakeTimers(); vi.setSystemTime(1_000);
        expect(() => elfEscape.createRound(['one'])).toThrow('2 to 12');
        expect(() => elfEscape.createRound(['one', 'one'])).toThrow('2 to 12');
        let round = elfEscape.createRound(['one', 'two']);
        useTinyMazes(round);
        const action = { revision: 0, direction: 'right' };
        expect(elfEscape.play(round, 'one', action)).toBeNull();
        vi.setSystemTime(state(round).startsAt);
        expect(elfEscape.play(round, 'spectator', action)).toBeNull();
        expect(elfEscape.play(round, 'one', { ...action, revision: 1 })).toBeNull();
        expect(elfEscape.play(round, 'one', { ...action, direction: 'teleport' })).toBeNull();
        expect(elfEscape.play(round, 'one', { ...action, direction: 'up' })).toBeNull();
        round = elfEscape.play(round, 'one', action)!.round;
        expect(state(round).runners['one']!.cell).toBe(7);
        expect(state(round).runners['two']!.cell).toBe(6);
        expect(elfEscape.play(round, 'one', { revision: 1, direction: 'right' })).toBeNull();
        vi.advanceTimersByTime(MAZE_STEP_MS);
        expect(elfEscape.play(round, 'one', action)).toBeNull();
        round = elfEscape.play(round, 'one', { revision: 1, direction: 'right' })!.round;
        expect(state(round).runners['one']!.stage).toBe(1);
        expect(state(round).runners['one']!.cell).toBe(6);
    });

    it('detects slow patrols, skipped ticks, movement through guards and walls shielding runners', () => {
        const maze = tinyMaze(); maze.patrols = [[11, 12, 13, 18, 17, 16]];
        expect(elfPosition(maze, maze.patrols[0]!, ELF_STEP_MS / 2)).toEqual({ x: 1.5, z: 2 });
        expect(caughtByElf(maze, 12, 0, 3 * ELF_STEP_MS)).toBe(true);
        expect(caughtByElf(maze, 6, 0, 10 * ELF_STEP_MS)).toBe(false);
        expect(caughtByElf(maze, 6, 0, 0, 11)).toBe(true);
        expect(caughtByElf(maze, 12, 0, 100 * ELF_STEP_MS)).toBe(true);
    });

    it('restarts only the caught player’s current stage without resetting elapsed time or completed splits', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        let round = elfEscape.createRound(['one', 'two']);
        useTinyMazes(round);
        state(round).mazes[1]!.patrols = [[11, 12, 13, 18, 17, 16]];
        const runner = state(round).runners['one']!;
        Object.assign(runner, { stage: 1, cell: 12, splits: [700], safeUntil: 3_000, checkedAt: 3_000 });
        const other = structuredClone(state(round).runners['two']);
        vi.setSystemTime(5_200);
        round = elfEscape.tick!(round, Date.now())!.round;
        const caught = state(round).runners['one']!;
        expect(caught).toMatchObject({ stage: 1, cell: 6, splits: [700], catches: 1, revision: 1, safeUntil: 7_000 });
        expect(state(round).startsAt).toBe(3_000);
        expect(state(round).runners['two']).toEqual({ ...other, checkedAt: 5_200 });
        round = elfEscape.tick!(round, 5_400)!.round;
        expect(state(round).runners['one']!.catches).toBe(1);
    });

    it('lets every runner finish all three stages and ranks lowest hundredths with ties', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        let round = elfEscape.createRound(['one', 'two', 'three']);
        useTinyMazes(round);
        let placements;
        for (const [index, id] of ['one', 'two', 'three'].entries()) {
            vi.setSystemTime(4_000 + (index === 0 ? 500 : index === 1 ? 1 : 4));
            for (let step = 0; step < 6; step++) {
                const runner = state(round).runners[id]!;
                const result = elfEscape.play(round, id, { revision: runner.revision, direction: 'right' })!;
                round = result.round; placements = result.placements;
                if (step < 5) vi.advanceTimersByTime(MAZE_STEP_MS);
            }
            expect(state(round).runners[id]!.stage).toBe(3);
            expect(state(round).runners[id]!.splits.reduce((sum, time) => sum + time, 0)).toBe(state(round).runners[id]!.finishMs);
            expect(state(round).finished).toBe(index === 2);
            expect(elfEscape.play(round, id, { revision: 6, direction: 'left' })).toBeNull();
        }
        expect(placements).toEqual([[['two'], ['three']], [['one']]]);
        expect(elfEscape.tick!(round, 100_000)).toBeNull();
        expect(formatMazeTime(0)).toBe('0.00s');
        expect(formatMazeTime(1_005)).toBe('1.01s');
        expect(formatMazeTime(12_345)).toBe('12.35s');
    });

    it('renders only the local runner’s maze, a live two-decimal clock, and accessible controls', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        const round = elfEscape.createRound(['one', 'two']);
        const html = renderToStaticMarkup(<elfEscape.PlayerView round={round} playerId="one" send={vi.fn()} />);
        expect(html).toContain('Your private 3D maze');
        expect(html).toContain('0.00s');
        expect(html).toContain('WASD');
        expect(html).toContain('aria-label="Move up"');
        expect(html).toContain('View full maze');
        expect(html).not.toContain('2: two');
        expect(renderToStaticMarkup(<elfEscape.PlayerView round={round} playerId="spectator" send={vi.fn()} />)).toContain('join the next game');
    });

    it('runs computer racers over time in the registered local preview', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        let preview = startPreview('elf-escape');
        const data = state(preview.round!);
        useTinyMazes(preview.round!);
        expect(data.finished).toBe(false);
        for (let tick = 0; tick < 6; tick++) {
            vi.setSystemTime(state(preview.round!).nextBotMove);
            preview = tickPreview(preview, Date.now());
        }
        expect(state(preview.round!).runners['preview-bot-1']!.stage).toBe(3);
        expect(state(preview.round!).runners['local-preview-player']!.stage).toBe(0);
        expect(state(preview.round!).finished).toBe(false);
    });

    it('allows local computer racers to finish the generated guarded mazes', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        let preview = startPreview('elf-escape');
        state(preview.round!).mazes = createElfMazes(42);
        for (let tick = 0; tick < 2_000 && state(preview.round!).previewBots.some((id) => state(preview.round!).runners[id]!.finishMs === null); tick++) {
            vi.setSystemTime(state(preview.round!).nextBotMove);
            preview = tickPreview(preview, Date.now());
        }
        for (const id of state(preview.round!).previewBots) expect(state(preview.round!).runners[id]!.stage).toBe(3);
    });
});
