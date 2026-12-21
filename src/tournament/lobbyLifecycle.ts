import type { Placements, Round, Tournament } from './types';
import { applyPlacements } from './scoring';
import { instanceState } from './gameInstances';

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
    const placements = instanceState(result.round)?.instances.map((instance) => instance.placements!) ?? [result.placements!];
    const players = result.placements && !drawnTiebreak
        ? placements.reduce((roster, instance) => applyPlacements(roster, instance, result.round.gameId, Boolean(current.jeopardy)), current.players)
        : current.players;
    const jeopardy = current.jeopardy && result.placements ? { ...current.jeopardy,
        teams: current.jeopardy.teams.map((team) => {
            const earned = players.reduce((total, player, index) => total + (player.teamId === team.id ? player.score - current.players[index]!.score : 0), 0);
            const score = team.score + earned * 100;
            if (!Number.isSafeInteger(score)) throw new Error('Score is outside the supported range.');
            return { ...team, score };
        })
    } : current.jeopardy;
    return { ...current, round: result.round, players,
        ...(jeopardy ? { jeopardy } : {}),
        ...(result.placements ? { results: { placements: result.placements, endsAt: now + RESULTS_MS,
            ...(instanceState(result.round) ? { instances: placements } : {}) } } : {}) };
}

export function returnToLobby(current: Tournament, roundId: string, endsAt: number, now: number, nextGame: string): Tournament | null {
    if (!current.results || current.round?.id !== roundId || current.results.endsAt !== endsAt || now < endsAt) return null;
    return endRoundToLobby(current, nextGame);
}
