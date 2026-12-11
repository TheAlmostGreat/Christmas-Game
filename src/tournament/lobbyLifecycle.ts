import type { Placements, Round, Tournament } from './types';
import { applyPlacements } from './scoring';

export const RESULTS_MS = 10000;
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
    const next = { ...current, round: null, gameId: current.finalPodium ? current.gameId : nextGame };
    delete next.results;
    return next;
}
