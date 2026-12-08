import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { addTile, gameOver, move, newBoard } from './board2048';
import { game2048 } from './game2048';
import type { PlayerGameProps, Round } from './types';

describe('2048', () => {
    it('starts with two tiles and creates 2s or 4s in empty cells', () => {
        expect(newBoard(() => 0).filter(Boolean)).toEqual([2, 2]);
        const board = addTile(Array<number>(16).fill(0), () => 0.99);
        expect(board[15]).toBe(4);
    });
    it('merges each tile once and awards the merged values', () => {
        const board = [2, 2, 2, 2, ...Array<number>(12).fill(0)];
        const result = move(board, 'left');
        expect(result.board.slice(0, 4)).toEqual([4, 4, 0, 0]);
        expect(result.points).toBe(8);
        expect(move(board, 'right').board.slice(0, 4)).toEqual([0, 0, 4, 4]);
    });
    it('moves and merges vertically towards the chosen edge', () => {
        const board = [2, 0, 0, 0, 2, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0];
        expect(move(board, 'up').board.filter((_v, i) => i % 4 === 0)).toEqual([4, 4, 0, 0]);
        expect(move(board, 'down').board.filter((_v, i) => i % 4 === 0)).toEqual([0, 0, 4, 4]);
    });
    it('rejects unchanged moves and detects a truly blocked board', () => {
        expect(move([2, ...Array<number>(15).fill(0)], 'left').changed).toBe(false);
        expect(gameOver([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2])).toBe(true);
        expect(gameOver([2, 2, 4, 8, 4, 8, 2, 4, 8, 2, 4, 8, 2, 4, 8, 2])).toBe(false);
    });
    it('spawns only in empty cells with the 90%/10% boundary and leaves full boards alone', () => {
        const board = [2, 0, 4, ...Array<number>(13).fill(2)];
        const random = vi.fn().mockReturnValueOnce(0.75).mockReturnValueOnce(0.9);
        expect(addTile(board, random)[1]).toBe(4);
        expect(board[1]).toBe(0);
        expect(addTile(board, () => 0.899)[1]).toBe(2);
        const full = Array<number>(16).fill(2);
        const unused = vi.fn();
        expect(addTile(full, unused)).toEqual(full);
        expect(unused).not.toHaveBeenCalled();
    });
    it('compresses gaps before merging without merging a new tile twice', () => {
        const board = [2, 0, 2, 4, 4, 4, 8, 0, ...Array<number>(8).fill(0)];
        const result = move(board, 'left');
        expect(result.board.slice(0, 8)).toEqual([4, 4, 0, 0, 8, 8, 0, 0]);
        expect(result.points).toBe(12);
        expect(board.slice(0, 4)).toEqual([2, 0, 2, 4]);
    });
    it('detects an empty cell and vertical matches without wrapping rows', () => {
        expect(gameOver([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 0])).toBe(false);
        expect(gameOver([2, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2])).toBe(false);
        expect(gameOver([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2])).toBe(true);
    });
});

describe('2048 tournament plugin', () => {
    const makeRound = (board: number[], score = 0): Round => ({
        id: 'round', gameId: '2048',
        data: { alice: { board, score }, bob: { board: [2, ...Array<number>(15).fill(0)], score: 7 } }
    });

    it('scores merges once, spawns only on a valid move, and isolates players', () => {
        const board = [2, 2, 2, 2, ...Array<number>(12).fill(0)];
        const round = makeRound(board, 4);
        const random = vi.spyOn(Math, 'random').mockReturnValue(0);
        try {
            const result = game2048.play(round, 'alice', 'left')!;
            expect(result.points).toBe(8);
            expect(result.round.data).toEqual({
                alice: { board: [4, 4, 2, 0, ...Array<number>(12).fill(0)], score: 12 },
                bob: { board: [2, ...Array<number>(15).fill(0)], score: 7 }
            });
            expect(round.data).toEqual(makeRound(board, 4).data);
            random.mockClear();
            expect(game2048.play(round, 'bob', 'left')).toBeNull();
            expect(game2048.play(round, 'unknown', 'right')).toBeNull();
            expect(game2048.play(round, 'alice', 'invalid')).toBeNull();
            expect(random).not.toHaveBeenCalled();
        } finally {
            random.mockRestore();
        }
    });
    it('handles player IDs matching object prototype properties', () => {
        let round = game2048.createRound([]);
        expect(game2048.play(round, 'constructor', 'left')).toBeNull();
        round = game2048.addPlayer(round, '__proto__');
        expect(Object.hasOwn(round.data as object, '__proto__')).toBe(true);
        expect(game2048.addPlayer(round, '__proto__')).toBe(round);
        expect(game2048.addPlayer(round, 'constructor')).not.toBe(round);
    });
    it('continues after reaching 2048 and marks blocked boards complete', () => {
        const round = makeRound([1024, 1024, ...Array<number>(14).fill(0)]);
        const result = game2048.play(round, 'alice', 'left')!;
        expect(result.points).toBe(2048);
        expect(renderToStaticMarkup(createElement(game2048.PlayerView, { round: result.round, playerId: 'alice', send: vi.fn() }))).toContain('2048 reached! Keep playing.');
        expect(game2048.play(result.round, 'alice', 'right')).not.toBeNull();
        const blocked = makeRound([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2]);
        expect(game2048.play(blocked, 'alice', 'left')).toBeNull();
        expect(renderToStaticMarkup(createElement(game2048.PlayerView, { round: blocked, playerId: 'alice', send: vi.fn() }))).toContain('No moves left.');
    });
    it('rejects malformed or unsafe board state', () => {
        for (const tile of [1, 3, 4503599627370497]) {
            expect(() => game2048.play(makeRound([tile, ...Array<number>(15).fill(0)]), 'alice', 'right')).toThrow('Invalid 2048 board');
        }
        expect(() => game2048.play(makeRound(Array<number>(16), 0), 'alice', 'right')).toThrow('Invalid 2048 board');
        expect(() => game2048.play(makeRound([2, 2, ...Array<number>(14).fill(0)], -1), 'alice', 'left')).toThrow('Invalid 2048 board');
        expect(() => game2048.play(makeRound([2 ** 52, 2 ** 52, ...Array<number>(14).fill(0)]), 'alice', 'left')).toThrow('outside the supported range');
    });
    it('handles keyboard and touch gestures only while the board is playable', async () => {
        let keydown: ((event: KeyboardEvent) => void) | undefined;
        vi.stubGlobal('window', {
            addEventListener: (_name: string, handler: (event: KeyboardEvent) => void) => { keydown = handler; },
            removeEventListener: () => { keydown = undefined; }
        });
        vi.stubGlobal('HTMLElement', class {
            isContentEditable = true;
            closest(): null { return null; }
        });
        vi.doMock('react', async (importOriginal) => ({
            ...await importOriginal<typeof import('react')>(),
            useRef: (initial: unknown) => ({ current: initial }),
            useEffect: (effect: () => void) => { effect(); }
        }));
        try {
            vi.resetModules();
            const { game2048: game } = await import('./game2048');
            const render = game.PlayerView as (props: PlayerGameProps) => ReactElement<{ children: ReactElement[] }>;
            const send = vi.fn();
            const round = makeRound([2, ...Array<number>(15).fill(0)]);
            const view = render({ round, playerId: 'alice', send });
            const preventDefault = vi.fn();
            keydown!({ key: 'ArrowUp', target: null, preventDefault } as unknown as KeyboardEvent);
            expect(send).toHaveBeenCalledWith('up');
            expect(preventDefault).toHaveBeenCalledOnce();
            keydown!({ key: 'ArrowDown', target: null, ctrlKey: true, preventDefault } as unknown as KeyboardEvent);
            keydown!({ key: 'ArrowDown', target: new HTMLElement(), preventDefault } as unknown as KeyboardEvent);
            keydown!({ key: 'toString', target: null, preventDefault } as unknown as KeyboardEvent);
            expect(send).toHaveBeenCalledTimes(1);

            const board = view.props.children[2] as ReactElement<{
                onTouchStart: (event: unknown) => void;
                onTouchEnd: (event: unknown) => void;
                onTouchCancel: () => void;
            }>;
            const start = { identifier: 1, clientX: 10, clientY: 10 };
            board.props.onTouchStart({ touches: [start] });
            board.props.onTouchEnd({ changedTouches: [{ ...start, clientX: 70 }] });
            expect(send).toHaveBeenLastCalledWith('right');
            board.props.onTouchStart({ touches: [start] });
            board.props.onTouchCancel();
            board.props.onTouchEnd({ changedTouches: [{ ...start, clientY: 90 }] });
            board.props.onTouchStart({ touches: [start, { ...start, identifier: 2 }] });
            board.props.onTouchEnd({ changedTouches: [{ ...start, clientY: 90 }] });
            expect(send).toHaveBeenCalledTimes(2);
            const blocked = makeRound([2, 4, 2, 4, 4, 2, 4, 2, 2, 4, 2, 4, 4, 2, 4, 2]);
            render({ round: blocked, playerId: 'alice', send });
            keydown!({ key: 'ArrowUp', target: null, preventDefault } as unknown as KeyboardEvent);
            expect(send).toHaveBeenCalledTimes(2);
        } finally {
            vi.doUnmock('react');
            vi.resetModules();
            vi.unstubAllGlobals();
        }
    });
});
