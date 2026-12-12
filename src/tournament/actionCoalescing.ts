import type { Round } from './types';

/** Only inputs representing a complete latest state may replace an unsent input. */
export function gameActionCoalesceKey(round: Round, action: unknown): string | undefined {
    if (typeof action !== 'object' || action === null) return undefined;
    const key = [round.gameId, round.id];
    if (round.gameId === 'elf-escape' && 'input' in action) return JSON.stringify(key);
    if (round.gameId === 'penguin-parade' && ('direction' in action || 'target' in action)) return JSON.stringify(key);
    if (round.gameId === 'solstice-sled' && 'sequence' in action && 'x' in action && 'z' in action) return JSON.stringify(key);
    if (round.gameId === 'secret-santa' && 'type' in action && action.type === 'drawing') return JSON.stringify(key);
    if (round.gameId === 'gingerbread-slice' && 'type' in action && action.type === 'move'
        && 'stage' in action && typeof action.stage === 'number' && Number.isSafeInteger(action.stage)
        && 'slot' in action && (action.slot === 0 || action.slot === 1)) return JSON.stringify([...key, action.stage, action.slot]);
    return undefined;
}
