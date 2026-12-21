import type { Placements, Player } from './types';

/** Higher values rank first. Equal values share a competition rank. */
export function rankCompetitors(entries: { players: string[]; value: number }[]): Placements {
    const sorted = [...entries].sort((a, b) => b.value - a.value);
    const ranks: Placements = [];
    let previous: number | undefined;
    for (const entry of sorted) {
        if (previous !== entry.value) ranks.push([]);
        ranks[ranks.length - 1]!.push(entry.players);
        previous = entry.value;
    }
    return ranks;
}

export function placementPoints(rank: number, gameId?: string): number {
    return gameId === 'festive-fighters' ? (rank === 1 ? 1 : 0) : Math.max(0, 7 - rank);
}

/** Game teams normally score once per tournament team; Jeopardy credits each player's performance. */
export function applyPlacements(players: Player[], placements: Placements, gameId?: string, creditEachPlayer = false): Player[] {
    const byId = new Map(players.map((player) => [player.id, player]));
    const seen = new Set<string>();
    const additions = new Map<string, number>();
    let rank = 1;
    for (const tie of placements) {
        if (!tie.length) throw new Error('The game produced invalid placements.');
        const points = placementPoints(rank, gameId);
        for (const competitors of tie) {
            if (!competitors.length) throw new Error('The game produced invalid placements.');
            const teams = new Set<string>();
            for (const id of competitors) {
                const player = byId.get(id);
                if (!player || seen.has(id)) throw new Error('The game produced invalid placements.');
                seen.add(id);
                const team = creditEachPlayer ? player.id : player.teamId ?? player.id;
                if (!teams.has(team)) {
                    additions.set(id, (additions.get(id) ?? 0) + points);
                    teams.add(team);
                }
            }
        }
        rank += tie.length;
    }
    const updated = players.map((player) => ({ ...player, score: player.score + (additions.get(player.id) ?? 0) }));
    if (!updated.every((player) => Number.isSafeInteger(player.score))) throw new Error('Score is outside the supported range.');
    return updated;
}

/** Keep tournament teammates on the same side in games with two sides. */
export function gameSides(players: Player[]): string[][] {
    const groups = new Map<string, string[]>();
    for (const player of players) {
        const id = player.teamId ?? player.id;
        groups.set(id, [...(groups.get(id) ?? []), player.id]);
    }
    const sides: string[][] = [[], []];
    for (const group of groups.values()) {
        const side = sides[0]!.length <= sides[1]!.length ? sides[0]! : sides[1]!;
        side.push(...group);
    }
    if (!sides[0]!.length || !sides[1]!.length) throw new Error('This game needs at least two tournament teams.');
    return sides;
}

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
