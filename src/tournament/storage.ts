import type { Player } from './types';

const ID_KEY = 'christmas-game.player-id';
const NAME_KEY = 'christmas-game.display-name';
const SCORES_KEY = 'christmas-game.scores.v1';

export function getIdentity(): { id: string; name: string } {
    // Older or insecure browser contexts may lack this API despite the DOM types.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    if (!globalThis.crypto?.randomUUID) throw new Error('A secure connection (HTTPS or localhost) is required to create a player ID.');
    let id = localStorage.getItem(ID_KEY);
    if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem(ID_KEY, id);
    }
    return { id, name: localStorage.getItem(NAME_KEY) ?? '' };
}

export function saveName(name: string): void {
    localStorage.setItem(NAME_KEY, name);
}

export function loadScores(): Player[] | null {
    const stored = localStorage.getItem(SCORES_KEY);
    if (stored === null) return null;
    const value: unknown = JSON.parse(stored);
    if (!Array.isArray(value) || !value.every((player: unknown) =>
        typeof player === 'object' && player !== null &&
        typeof (player as Player).id === 'string' &&
        typeof (player as Player).name === 'string' &&
        Number.isSafeInteger((player as Player).score))) {
        throw new Error('Saved scores are invalid. They have not been overwritten.');
    }
    return value.map((player: Player) => ({ id: player.id, name: player.name, score: player.score, connected: false }));
}

export function saveScores(players: Player[]): void {
    localStorage.setItem(SCORES_KEY, JSON.stringify(players.map(({ id, name, score }) => ({ id, name, score }))));
}
