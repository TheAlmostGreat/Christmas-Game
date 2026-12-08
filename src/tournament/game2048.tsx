import { useEffect, useRef } from 'react';
import { addTile, gameOver, move, newBoard, type Board, type Direction } from './board2048';
import type { GamePlugin, PlayerGameProps, Round } from './types';

interface BoardState { board: Board; score: number }
type Boards = Record<string, BoardState>;

function boardsFor(round: Round): Boards {
    const value = round.data;
    if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('Invalid 2048 game state.');
    const entries: unknown[] = Object.values(value);
    for (const board of entries) {
        if (typeof board !== 'object' || board === null || !('board' in board) || !Array.isArray(board.board)
            || board.board.length !== 16 || !Array.from(board.board).every((tile: unknown) =>
                typeof tile === 'number' && Number.isSafeInteger(tile)
                && (tile === 0 || (tile >= 2 && tile === 2 ** Math.floor(Math.log2(tile)))))
            || !('score' in board) || typeof board.score !== 'number' || !Number.isSafeInteger(board.score) || board.score < 0) throw new Error('Invalid 2048 board.');
    }
    return value as Boards;
}

function PuzzleView({ round, playerId, send }: PlayerGameProps): React.ReactNode {
    const boards = boardsFor(round);
    const player = Object.hasOwn(boards, playerId) ? boards[playerId] : undefined;
    const finished = player ? gameOver(player.board) : true;
    const touch = useRef<{ id: number; x: number; y: number } | null>(null);
    useEffect(() => {
        function keydown(event: KeyboardEvent): void {
            const directions: Record<string, Direction> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
            const direction = Object.hasOwn(directions, event.key) ? directions[event.key] : undefined;
            const target = event.target;
            if (!direction || finished || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey
                || (target instanceof HTMLElement && (target.isContentEditable || target.closest('input, textarea, select, [contenteditable="true"]')))) return;
            event.preventDefault();
            send(direction);
        }
        window.addEventListener('keydown', keydown);
        return () => { window.removeEventListener('keydown', keydown); };
    }, [send, finished]);
    if (!player) return <p>Your board is being prepared.</p>;
    return <>
        <p>Combine matching tiles to reach 2048. Each merge adds its value to your tournament score.</p>
        <p><strong>Game points: {player.score}</strong> {player.board.some((tile) => tile >= 2048) && ' · 2048 reached! Keep playing.'}</p>
        <div className="board2048" aria-label="2048 board" onTouchStart={(event) => {
            const point = event.touches.length === 1 ? event.touches[0] : undefined;
            touch.current = point && !finished ? { id: point.identifier, x: point.clientX, y: point.clientY } : null;
        }} onTouchEnd={(event) => {
            const start = touch.current;
            touch.current = null;
            const point = start ? Array.from(event.changedTouches).find((item) => item.identifier === start.id) : undefined;
            if (!point || !start || finished) return;
            const x = point.clientX - start.x;
            const y = point.clientY - start.y;
            if (Math.max(Math.abs(x), Math.abs(y)) < 25) return;
            send(Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up'));
        }} onTouchCancel={() => { touch.current = null; }}>
            {player.board.map((tile, index) => <div key={index} className={`tile tile-${Math.min(tile, 2048)}`} aria-label={tile ? String(tile) : 'empty'}>{tile || ''}</div>)}
        </div>
        {finished ? <p role="status">No moves left. Your game is complete.</p> :
            <div className="directions" aria-label="Move tiles">
                <button onClick={() => { send('up'); }} aria-label="Move up">↑</button>
                <div><button onClick={() => { send('left'); }} aria-label="Move left">←</button><button onClick={() => { send('down'); }} aria-label="Move down">↓</button><button onClick={() => { send('right'); }} aria-label="Move right">→</button></div>
            </div>}
    </>;
}

export const game2048: GamePlugin = {
    id: '2048',
    name: '2048',
    createRound: (playerIds) => ({
        id: crypto.randomUUID(), gameId: '2048',
        data: Object.fromEntries(playerIds.map((id) => [id, { board: newBoard(), score: 0 }]))
    }),
    addPlayer: (round, playerId) => {
        const boards = boardsFor(round);
        return Object.hasOwn(boards, playerId) ? round : { ...round, data: { ...boards, [playerId]: { board: newBoard(), score: 0 } } };
    },
    play: (round, playerId, action) => {
        if (action !== 'up' && action !== 'down' && action !== 'left' && action !== 'right') return null;
        const boards = boardsFor(round);
        const current = Object.hasOwn(boards, playerId) ? boards[playerId] : undefined;
        if (!current) return null;
        const result = move(current.board, action);
        if (!result.changed) return null;
        const score = current.score + result.points;
        if (!Number.isSafeInteger(score)) throw new Error('Game score is outside the supported range.');
        return { round: { ...round, data: { ...boards, [playerId]: { board: addTile(result.board), score } } }, points: result.points };
    },
    PlayerView: PuzzleView
};
