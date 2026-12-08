import type { GamePlugin } from './types';
import { holidayQuiz } from './quiz';
import { game2048 } from './game2048';

/** Register new games here. Game-specific assets, rendering, and scoring belong in their plugin. */
export const games: readonly GamePlugin[] = [holidayQuiz, game2048];

export function randomGame(excludeId?: string): GamePlugin {
    if (games.length === 0) throw new Error('No games are registered.');
    const options = games.length > 1 ? games.filter((game) => game.id !== excludeId) : games;
    return options[Math.floor(Math.random() * options.length)]!;
}

export function getGame(id: string): GamePlugin {
    const game = games.find((item) => item.id === id);
    if (!game) throw new Error(`Unknown game: ${id}`);
    return game;
}
