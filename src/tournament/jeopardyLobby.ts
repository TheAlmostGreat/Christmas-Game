import type { JeopardyTeamId } from './jeopardy';
import type { Player } from './types';

const teams: readonly JeopardyTeamId[] = ['red', 'blue', 'green', 'orange'];

/** Reconnecting players keep their team; new players join a randomly selected smallest team. */
export function assignJeopardyTeam(players: readonly Player[], playerId: string, random = Math.random): JeopardyTeamId {
    const existing = players.find((player) => player.id === playerId);
    if (existing && teams.some((team) => team === existing.teamId)) return existing.teamId as JeopardyTeamId;
    const counts = teams.map((team) => players.filter((player) => player.teamId === team).length);
    const minimum = Math.min(...counts);
    const eligible = teams.filter((_, index) => counts[index] === minimum);
    return eligible[Math.floor(random() * eligible.length)]!;
}
