import type { Placements, Round, Tournament } from './types';
import { applyPlacements } from './scoring';

export const RESULTS_MS = 10000;

export function setGameOrder(current: Tournament, gameOrder: string[]): Tournament {
    if (current.round || current.finalPodium) return current;
    return { ...current, gameOrder, gameId: gameOrder[0] ?? current.gameId };
}

export function endRoundToLobby(current: Tournament, fallbackGame: string): Tournament {
    if (!current.round) return current;
    const gameOrder = current.gameOrder ?? [];
    const remaining = !current.finalPodium && gameOrder[0] === current.round.gameId ? gameOrder.slice(1) : gameOrder;
    const next = { ...current, round: null, gameOrder: remaining,
        gameId: current.finalPodium ? current.gameId : remaining[0] ?? fallbackGame };
    delete next.results;
    return next;
}

export function applyRoundResult(current: Tournament, result: { round: Round; placements?: Placements | undefined }, now: number): Tournament {
    if (current.results) return current;
    const drawnTiebreak = current.finalPodium && result.round.gameId === 'festive-fighters'
        && result.placements && result.placements[0]?.length !== 1;
    return { ...current, round: result.round,
        players: result.placements && !drawnTiebreak ? applyPlacements(current.players, result.placements, result.round.gameId) : current.players,
        ...(result.placements ? { results: { placements: result.placements, endsAt: now + RESULTS_MS } } : {}) };
}

export function returnToLobby(current: Tournament, roundId: string, endsAt: number, now: number, nextGame: string): Tournament | null {
    if (!current.results || current.round?.id !== roundId || current.results.endsAt !== endsAt || now < endsAt) return null;
    return endRoundToLobby(current, nextGame);
}
