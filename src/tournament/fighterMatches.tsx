import { createElement } from 'react';
import { avatarName, isAvatarId, type AvatarId } from './avatars';
import type { GamePlugin, Placements, Player, PlayerGameProps, Round } from './types';

export interface FighterSeat {
    playerId: string;
    avatarId: AvatarId;
}

export interface FighterMatchSelection {
    seats: [FighterSeat, FighterSeat];
}

interface FighterMatch extends FighterMatchSelection {
    round: Round;
    placements?: Placements;
}

interface FighterMatchesState {
    kind: 'fighter-matches';
    matches: FighterMatch[];
    finished: boolean;
}

function matchesState(round: Round): FighterMatchesState | null {
    const data = round.data;
    if (typeof data !== 'object' || data === null || !('kind' in data) || data.kind !== 'fighter-matches') return null;
    return data as FighterMatchesState;
}

export function isRoundParticipant(round: Round | null, playerId: string): boolean {
    return round !== null && (!round.participantIds || round.participantIds.includes(playerId));
}

export function waitingRoomPlayers(players: readonly Player[], round: Round | null): Player[] {
    return players.filter((player) => !isRoundParticipant(round, player.id));
}

export function createFighterMatches(game: GamePlugin, players: readonly Player[], selections: readonly FighterMatchSelection[]): Round {
    if (game.id !== 'festive-fighters' || !selections.length) throw new Error('Create at least one Festive Fighters match.');
    const participantIds: string[] = [];
    for (const selection of selections) {
        for (const seat of selection.seats) {
            if (!players.some((player) => player.id === seat.playerId && player.connected)) throw new Error('Select connected players for every match.');
            if (participantIds.includes(seat.playerId)) throw new Error('A player can only enter one match in a round.');
            if (!isAvatarId(seat.avatarId)) throw new Error('Select a character for every player.');
            participantIds.push(seat.playerId);
        }
    }
    return {
        id: crypto.randomUUID(), gameId: game.id, participantIds,
        data: {
            kind: 'fighter-matches', finished: false,
            matches: selections.map((selection) => ({
                seats: selection.seats.map((seat) => ({ ...seat })) as [FighterSeat, FighterSeat],
                round: game.createRound(selection.seats.map((seat) => seat.playerId))
            }))
        } satisfies FighterMatchesState
    };
}

function matchPlayers(players: readonly Player[], match: FighterMatch): Player[] {
    return players.filter((player) => match.seats.some((seat) => seat.playerId === player.id))
        .map((player) => ({ ...player, avatarId: match.seats.find((seat) => seat.playerId === player.id)!.avatarId }));
}

export function FighterMatchesSummary({ round, players }: { round: Round; players: readonly Player[] }): React.ReactNode {
    const data = matchesState(round);
    if (!data) return null;
    return <section aria-label="Fighter match status">
        {data.matches.map((match, index) => <p key={match.round.id}>
            <strong>Match {index + 1}: </strong>
            {match.seats.map((seat) => `${players.find((player) => player.id === seat.playerId)?.name ?? 'Player'} (${avatarName(seat.avatarId)})`).join(' vs ')}
            {' — '}{match.placements ? 'Finished' : 'Fighting'}
        </p>)}
    </section>;
}

function updateMatches(round: Round, data: FighterMatchesState): { round: Round; points: number; placements?: Placements } {
    const finished = data.matches.every((match) => match.placements !== undefined);
    const next = { ...round, data: { ...data, finished } };
    if (!finished) return { round: next, points: 0 };
    const placements: Placements = [];
    for (const match of data.matches) {
        match.placements!.forEach((tie, rank) => {
            placements[rank] ??= [];
            placements[rank].push(...tie);
        });
    }
    return { round: next, points: 0, placements };
}

/** Ordinary two-player previews still use the original duel plugin. */
export function withFighterMatches(game: GamePlugin): GamePlugin {
    function MatchesView(props: PlayerGameProps): React.ReactNode {
        const data = matchesState(props.round);
        if (!data) return createElement(game.PlayerView, props);
        const match = data.matches.find((item) => item.seats.some((seat) => seat.playerId === props.playerId));
        if (!match) return <p>Your match has not been assigned. Stay in the waiting room.</p>;
        const players = matchPlayers(props.players ?? [], match);
        const player = players.find((item) => item.id === props.playerId);
        return createElement(game.PlayerView, { ...props, round: match.round, players, ...(player ? { player } : {}) });
    }

    const multiGame = { ...game };
    delete multiGame.playerCount;
    return {
        ...multiGame,
        previewPlayerCount: 2,
        createRound: (ids, teams) => {
            if (ids.length <= 2) return game.createRound(ids, teams);
            if (ids.length > 32 || ids.length % 2 !== 0 || new Set(ids).size !== ids.length) {
                throw new Error('Automatic fighter matches need an even number of different players, up to 32. Use match setup to leave one player waiting.');
            }
            const halfway = ids.length / 2;
            return createFighterMatches(game, ids.map((id) => ({
                id, name: id, avatarId: null, connected: true, score: 0
            })), ids.slice(0, halfway).map((id, index) => ({
                seats: [{ playerId: id, avatarId: 'harry' }, { playerId: ids[index + halfway]!, avatarId: 'harry' }]
            })));
        },
        PlayerView: MatchesView,
        addPlayer: (round, playerId) => matchesState(round) ? round : game.addPlayer(round, playerId),
        play: (round, playerId, action) => {
            const data = matchesState(round);
            if (!data) return game.play(round, playerId, action);
            if (data.finished) return null;
            const index = data.matches.findIndex((match) => match.seats.some((seat) => seat.playerId === playerId));
            const match = data.matches[index];
            if (!match || match.placements) return null;
            const result = game.play(match.round, playerId, action);
            if (!result) return null;
            const matches = [...data.matches];
            matches[index] = { ...match, round: result.round, ...(result.placements ? { placements: result.placements } : {}) };
            return updateMatches(round, { ...data, matches });
        },
        tick: (round, now) => {
            const data = matchesState(round);
            if (!data) return game.tick?.(round, now) ?? null;
            if (data.finished) return null;
            const matches = data.matches.map((match) => {
                if (match.placements) return match;
                const result = game.tick?.(match.round, now);
                if (!result) return match;
                return { ...match, round: result.round, ...(result.placements ? { placements: result.placements } : {}) };
            });
            return matches.some((match, index) => match !== data.matches[index]) ? updateMatches(round, { ...data, matches }) : null;
        }
    };
}
