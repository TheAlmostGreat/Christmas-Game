import { colorNames, festiveColors, fourPlayers, Present, randomColor, type FestiveColor } from './partyArt';
import type { GamePlugin, PlayerGameProps, Round } from './types';

interface RelayTeam {
    players: string[];
    turn: number;
    correct: number;
}
interface RelayState {
    teams: RelayTeam[];
    orders: FestiveColor[];
    finished: boolean;
}

function dataFor(round: Round): RelayState {
    const data = round.data;
    if (typeof data !== 'object' || data === null || !('teams' in data) || !Array.isArray(data.teams) || data.teams.length !== 2
        || !data.teams.every((team: unknown) => typeof team === 'object' && team !== null && 'players' in team && Array.isArray(team.players)
            && team.players.length === 2 && team.players.every((id: unknown) => typeof id === 'string')
            && 'turn' in team && typeof team.turn === 'number' && Number.isInteger(team.turn) && team.turn >= 0 && team.turn <= 6
            && 'correct' in team && typeof team.correct === 'number' && Number.isInteger(team.correct) && team.correct >= 0 && team.correct <= team.turn)
        || !('orders' in data) || !Array.isArray(data.orders) || data.orders.length !== 6
        || !data.orders.every((color: unknown) => festiveColors.some((item) => item === color))
        || !('finished' in data) || typeof data.finished !== 'boolean') throw new Error('Invalid Present Relay state.');
    return data as RelayState;
}

function RelayView({ round, playerId, players, send, preview }: PlayerGameProps): React.ReactNode {
    const data = dataFor(round);
    const index = data.teams.findIndex((team) => team.players.includes(playerId));
    if (index < 0) return <p>This relay is already underway. You can play in the next game.</p>;
    const team = data.teams[index]!;
    const other = data.teams[1 - index]!;
    const active = !data.finished && team.turn < 6 && team.players[team.turn % 2] === playerId;
    const display = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    return <>
        <p>Work together! Take turns packing the requested present. The team with the most correct orders wins 5 points per teammate; a tie earns 2 each.</p>
        <p><strong>Team {index === 0 ? 'A' : 'B'}: {team.correct} / {team.turn} · Other team: {other.correct} / {other.turn}</strong></p>
        <p>Your team: {team.players.map(display).join(' & ')}<br />Other team: {other.players.map(display).join(' & ')}</p>
        {data.finished ? <p role="status">{team.correct === other.correct ? 'A festive tie!' : team.correct > other.correct ? 'Your team wins!' : 'The other team wins!'}</p>
            : team.turn === 6 ? <p role="status">Your team has finished. Waiting for the other team.</p>
                : !active ? <p role="status">{preview ? 'Waiting for your computer teammate.' : 'Waiting for your teammate to pack the next present.'}</p>
                    : <>
                        <div className="party-prompt">Order {team.turn + 1} of 6: <strong>{colorNames[data.orders[team.turn]!]}</strong></div>
                        <div className="party-choices">
                            {festiveColors.map((color) => <button key={color} className="party-choice" onClick={() => { send({ turn: team.turn, color }); }}>
                                <Present color={color} /><span>{colorNames[color]}</span>
                            </button>)}
                        </div>
                    </>}
    </>;
}

export const presentRelay: GamePlugin = {
    id: 'present-relay',
    name: 'Present Relay',
    mode: '2v2',
    playerCount: 4,
    createRound: (ids) => {
        const players = fourPlayers(ids);
        return {
            id: crypto.randomUUID(), gameId: 'present-relay',
            data: { teams: [{ players: players.slice(0, 2), turn: 0, correct: 0 }, { players: players.slice(2), turn: 0, correct: 0 }], orders: Array.from({ length: 6 }, randomColor), finished: false }
        };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = dataFor(round);
        const index = data.teams.findIndex((team) => team.players.includes(playerId));
        if (index < 0 || data.finished) return null;
        const team = data.teams[index]!;
        if (team.turn >= 6 || team.players[team.turn % 2] !== playerId || typeof action !== 'object' || action === null
            || !('turn' in action) || action.turn !== team.turn || !('color' in action)
            || typeof action.color !== 'string' || !festiveColors.some((color) => color === action.color)) return null;
        const teams = data.teams.map((item, i) => i === index ? { ...item, turn: item.turn + 1, correct: item.correct + (action.color === data.orders[item.turn] ? 1 : 0) } : item);
        const finished = teams.every((item) => item.turn === 6);
        const awards: Record<string, number> = {};
        if (finished) {
            for (const [i, item] of teams.entries()) {
                const points = item.correct === teams[1 - i]!.correct ? 2 : item.correct > teams[1 - i]!.correct ? 5 : 0;
                for (const id of item.players) awards[id] = points;
            }
        }
        return { round: { ...round, data: { ...data, teams, finished } }, points: 0, ...(finished ? { awards } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = dataFor(round);
        const team = data.teams.find((item) => item.players.includes(id));
        if (!team || data.finished || team.turn >= 6 || team.players[team.turn % 2] !== id) return null;
        return { turn: team.turn, color: Math.random() < .75 ? data.orders[team.turn] : randomColor() };
    },
    PlayerView: RelayView
};
