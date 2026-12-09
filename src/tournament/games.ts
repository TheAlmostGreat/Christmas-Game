import type { GamePlugin } from './types';
import { holidayQuiz } from './quiz';
import { game2048 } from './game2048';
import { snowflakeSteps } from './snowflakeSteps';
import { presentRelay } from './presentRelay';
import { lanternLookout } from './lanternLookout';
import { iceBump } from './iceBump';
import { hexHops } from './hexHops';
import { sleighSort } from './sleighSort';
import { holidayRooms } from './holidayRooms';
import { chameleon } from './chameleon';

/** Register new games here. Game-specific assets, rendering, and scoring belong in their plugin. */
export const games: readonly GamePlugin[] = [holidayQuiz, game2048, snowflakeSteps, presentRelay, lanternLookout, iceBump, hexHops, sleighSort, holidayRooms, chameleon];

export function randomGame(excludeId?: string): GamePlugin {
    if (games.length === 0) throw new Error('No games are registered.');
    const automatic = games.filter((game) => !game.manualOnly);
    const options = automatic.length > 1 ? automatic.filter((game) => game.id !== excludeId) : automatic;
    return options[Math.floor(Math.random() * options.length)]!;
}

export function getGame(id: string): GamePlugin {
    const game = games.find((item) => item.id === id);
    if (!game) throw new Error(`Unknown game: ${id}`);
    return game;
}
