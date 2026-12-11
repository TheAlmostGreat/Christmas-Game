import type { Player } from './types';

export function assignTournamentTeam(players: Player[], playerId: string, teamId: string): Player[] {
    const player = players.find((item) => item.id === playerId);
    if (!player) throw new Error('The player no longer exists.');
    const currentId = player.teamId ?? player.id;
    const current = players.filter((item) => (item.teamId ?? item.id) === currentId);
    if (teamId === currentId || (!teamId && current.length === 1)) return players;
    if (current.some((item) => item.score !== 0)) throw new Error('A team with points cannot be changed.');

    const target = teamId ? players.filter((item) => (item.teamId ?? item.id) === teamId) : [];
    if (teamId && !target.length) throw new Error('The selected team no longer exists.');
    if (target.length >= 2) throw new Error('Tournament teams can have at most two players.');
    if (target.some((item) => item.score !== 0)) throw new Error('A team with points cannot be changed.');

    const nextId = teamId || crypto.randomUUID();
    return players.map((item) => item.id === playerId ? { ...item, teamId: nextId } : item);
}
