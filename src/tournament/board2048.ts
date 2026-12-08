export type Direction = 'up' | 'down' | 'left' | 'right';
export type Board = number[];

export function addTile(board: Board, random = Math.random): Board {
    const empty = board.map((value, index) => value === 0 ? index : -1).filter((index) => index >= 0);
    if (empty.length === 0) return [...board];
    const next = [...board];
    next[empty[Math.floor(random() * empty.length)]!] = random() < 0.9 ? 2 : 4;
    return next;
}

export function newBoard(random = Math.random): Board {
    return addTile(addTile(Array<number>(16).fill(0), random), random);
}

export function move(board: Board, direction: Direction): { board: Board; points: number; changed: boolean } {
    const next = [...board];
    let points = 0;
    for (let line = 0; line < 4; line++) {
        const indices = Array.from({ length: 4 }, (_, i) => {
            if (direction === 'left') return line * 4 + i;
            if (direction === 'right') return line * 4 + 3 - i;
            if (direction === 'up') return i * 4 + line;
            return (3 - i) * 4 + line;
        });
        const values = indices.map((index) => board[index]!).filter((value) => value !== 0);
        const merged: number[] = [];
        for (let i = 0; i < values.length; i++) {
            const value = values[i]!;
            if (value === values[i + 1]) {
                const combined = value * 2;
                if (!Number.isSafeInteger(combined) || !Number.isSafeInteger(points + combined)) {
                    throw new Error('Game score is outside the supported range.');
                }
                merged.push(combined);
                points += combined;
                i++;
            } else merged.push(value);
        }
        indices.forEach((index, i) => { next[index] = merged[i] ?? 0; });
    }
    return { board: next, points, changed: next.some((value, index) => value !== board[index]) };
}

export function gameOver(board: Board): boolean {
    return board.every((value, index) => value !== 0
        && (index % 4 === 3 || value !== board[index + 1])
        && (index >= 12 || value !== board[index + 4]));
}
