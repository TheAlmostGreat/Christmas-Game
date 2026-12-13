import type { Tournament } from './types';

export function beginBriefing(current: Tournament, gameId: string, playerIds: string[]): Tournament {
    return { ...current, briefing: { gameId, playerIds, ready: [] } };
}

export function markReady(current: Tournament, playerId: string): Tournament {
    const { briefing } = current;
    if (!briefing || current.round || !briefing.playerIds.includes(playerId) || briefing.ready.includes(playerId)) return current;
    return { ...current, briefing: { ...briefing, ready: [...briefing.ready, playerId] } };
}

export function cancelBriefing(current: Tournament): Tournament {
    const next = { ...current };
    delete next.briefing;
    return next;
}

/** True when every briefed player who is still connected has readied up (and at least one has). */
export function briefingReady(current: Tournament): boolean {
    const { briefing } = current;
    if (!briefing || current.round) return false;
    const waiting = briefing.playerIds.filter((id) => current.players.some((player) => player.id === id && player.connected));
    return waiting.length > 0 && waiting.every((id) => briefing.ready.includes(id));
}
