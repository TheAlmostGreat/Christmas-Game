import type { Player } from './types';

export function applyGameScores(players: Player[], actorId: string | null, result: { points: number; awards?: Record<string, number> }): Player[] {
    if (!Number.isSafeInteger(result.points) || (actorId === null ? result.points !== 0 : !players.some((player) => player.id === actorId))
        || (result.awards && Object.entries(result.awards).some(([id, points]) =>
            !players.some((player) => player.id === id) || !Number.isSafeInteger(points)))) {
        throw new Error('The game produced invalid scores.');
    }
    const updated = players.map((player) => ({
        ...player,
        score: player.score + (player.id === actorId ? result.points : 0) + (result.awards?.[player.id] ?? 0)
    }));
    if (!updated.every((player) => Number.isSafeInteger(player.score))) throw new Error('Score is outside the supported range.');
    return updated;
}
