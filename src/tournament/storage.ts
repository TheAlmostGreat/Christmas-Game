import type { Player } from './types';
import { isAvatarId, type AvatarId } from './avatars';

const ID_KEY = 'christmas-game.player-id';
const NAME_KEY = 'christmas-game.display-name';
const AVATAR_KEY = 'christmas-game.avatar-id';
const SCORES_KEY = 'christmas-game.scores.v1';

export function getIdentity(): { id: string; name: string; avatarId: AvatarId | null } {
    // Older or insecure browser contexts may lack this API despite the DOM types.
    // eslint-disable-next-line @typescript-eslint/no-unnecessary-condition
    if (!globalThis.crypto?.randomUUID) throw new Error('A secure connection (HTTPS or localhost) is required to create a player ID.');
    let id = localStorage.getItem(ID_KEY);
    if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem(ID_KEY, id);
    }
    const avatarId = localStorage.getItem(AVATAR_KEY);
    if (avatarId !== null && !isAvatarId(avatarId)) throw new Error('The saved avatar is invalid.');
    return { id, name: localStorage.getItem(NAME_KEY) ?? '', avatarId };
}

export function saveName(name: string): void {
    localStorage.setItem(NAME_KEY, name);
}

export function saveAvatar(avatarId: AvatarId): void {
    localStorage.setItem(AVATAR_KEY, avatarId);
}

export function loadScores(): Player[] | null {
    const stored = localStorage.getItem(SCORES_KEY);
    if (stored === null) return null;
    const value: unknown = JSON.parse(stored);
    if (!Array.isArray(value) || !value.every((player: unknown) =>
        typeof player === 'object' && player !== null &&
        typeof (player as Player).id === 'string' &&
        typeof (player as Player).name === 'string' &&
        Number.isSafeInteger((player as Player).score) &&
        (!('teamId' in player) || (typeof player.teamId === 'string' && player.teamId.length > 0)) &&
        (!('avatarId' in player) || player.avatarId === null || isAvatarId(player.avatarId)))) {
        throw new Error('Saved scores are invalid. They have not been overwritten.');
    }
    return value.map((player: Player) => ({ id: player.id, name: player.name, score: player.score, avatarId: player.avatarId ?? null, connected: false,
        ...(player.teamId ? { teamId: player.teamId } : {}) }));
}

export function saveScores(players: Player[]): void {
    localStorage.setItem(SCORES_KEY, JSON.stringify(players.map(({ id, name, score, avatarId, teamId }) => ({ id, name, score, avatarId, ...(teamId ? { teamId } : {}) }))));
}

export function saveScoresIfChanged(previous: Player[], players: Player[]): boolean {
    const unchanged = previous.length === players.length && previous.every((player, index) => {
        const next = players[index]!;
        return player.id === next.id && player.name === next.name && player.score === next.score
            && player.avatarId === next.avatarId
            && (player.teamId === next.teamId || (!player.teamId && !next.teamId));
    });
    if (unchanged) return false;
    saveScores(players);
    return true;
}
