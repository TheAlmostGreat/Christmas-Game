import type { GamePlugin } from './types';
import { iceBump } from './iceBump';
import { holidayRooms } from './holidayRooms';
import { secretSanta } from './secretSanta';
import { chameleon } from './chameleon';
import { presentPop } from './presentPop';
import { gingerbreadSlice } from './gingerbreadSlice';
import { solsticeSled } from './solsticeSled';
import { garlandGauntlet } from './garlandGauntlet';
import { penguinParade } from './penguinParade';
import { iceChipper } from './iceChipper';
import { elfEscape } from './elfEscape';
import { penguinWhack } from './penguinWhack';
import { festiveFighters } from './festiveFighters';
import { withFighterMatches } from './fighterMatches';
import { withGameEnvironment } from './GameEnvironment';
import { withGameInstances } from './gameInstances';

/** Register new games here. Game-specific assets, rendering, and scoring belong in their plugin. */
export const games: readonly GamePlugin[] = [iceBump, holidayRooms, secretSanta, chameleon, presentPop, gingerbreadSlice, solsticeSled, garlandGauntlet, penguinParade, iceChipper, penguinWhack, elfEscape, withFighterMatches(festiveFighters)]
    .map(withGameInstances)
    .map((game) => ({ ...game, PlayerView: withGameEnvironment(game.PlayerView, game) }));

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
