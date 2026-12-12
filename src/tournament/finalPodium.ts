import type { Player, Round, Tournament } from './types';

export interface Standing {
    id: string;
    members: Player[];
    score: number;
    rank: number;
    standIn?: Player;
}

export function tournamentStandings(players: readonly Player[]): Standing[] {
    const groups = new Map<string, Player[]>();
    for (const player of players) {
        const id = player.teamId ?? player.id;
        groups.set(id, [...(groups.get(id) ?? []), player]);
    }
    const oddRoster = players.length % 2 !== 0;
    const averageScore = players.length
        ? Math.floor(players.reduce((sum, player) => sum + player.score, 0) / players.length)
        : 0;
    return [...groups.entries()].map(([id, members]) => ({
        id, members,
        ...(oddRoster && members.length === 1 ? {
            standIn: {
                id: `stand-in:${id}`, name: 'Stand-in', score: averageScore, connected: false,
                avatarId: null, teamId: id
            }
        } : {}),
        score: members.reduce((sum, player) => sum + player.score, 0)
            + (oddRoster && members.length === 1 ? averageScore : 0),
        rank: 0
    })).sort((a, b) => b.score - a.score).map((standing, index, sorted) => ({
        ...standing, rank: index > 0 && sorted[index - 1]!.score === standing.score
            ? sorted.findIndex((other) => other.score === standing.score) + 1 : index + 1
    }));
}

export function finalStandings(tournament: Tournament): Standing[] {
    const ids = new Set(tournament.finalPodium?.playerIds ?? []);
    return tournamentStandings(tournament.players.filter((player) => ids.has(player.id)));
}

export function concludeTournament(current: Tournament): Tournament {
    if (current.round || current.finalPodium || !current.players.length) return current;
    return { ...current, finalPodium: { id: crypto.randomUUID(), playerIds: current.players.map((player) => player.id), accepted: [] } };
}

export function tiebreakOpponent(current: Tournament, playerId: string): Player | undefined {
    if (!current.finalPodium || current.round) return undefined;
    const standings = finalStandings(current);
    const own = standings.find((standing) => standing.members.some((player) => player.id === playerId));
    if (!own || ![1, 2].includes(own.members.length) || own.members.some((player) => !player.connected)) return undefined;
    const tied = standings.filter((standing) => standing.score === own.score);
    if (tied.length !== 2 || tied.some((standing) => standing.members.length !== own.members.length
        || standing.members.some((player) => !player.connected))) return undefined;
    return tied.find((standing) => standing !== own)?.members[0];
}

export function acceptTiebreak(current: Tournament, playerId: string, podiumId: string, createRound: (ids: string[], teams?: string[][]) => Round): Tournament {
    const podium = current.finalPodium;
    if (podium?.id !== podiumId) return current;
    const opponent = tiebreakOpponent(current, playerId);
    if (!opponent) return current;
    const standings = finalStandings(current);
    const own = standings.find((standing) => standing.members.some((player) => player.id === playerId))!;
    const other = standings.find((standing) => standing.members.some((player) => player.id === opponent.id))!;
    if (own.members.some((player) => podium.accepted.includes(player.id))) return current;
    const otherStarter = other.members.find((player) => podium.accepted.includes(player.id));
    if (!otherStarter) {
        return { ...current, finalPodium: { ...podium, accepted: [...podium.accepted, playerId] } };
    }
    const ids = [otherStarter.id, playerId];
    const teams = [other, own].map((standing, index) => [
        ids[index]!, ...standing.members.map((player) => player.id).filter((id) => id !== ids[index])
    ]);
    return { ...current, gameId: 'festive-fighters', round: { ...createRound(ids, own.members.length === 2 ? teams : undefined), participantIds: teams.flat() },
        finalPodium: { ...podium, id: crypto.randomUUID(), accepted: [] } };
}
