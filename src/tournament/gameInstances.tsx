import { createElement } from 'react';
import { gameSides } from './scoring';
import type { GamePlugin, Placements, Player, PlayerGameProps, Round } from './types';

const SOCIAL_GAMES = new Set(['secret-santa', 'holiday-rooms', 'chameleon']);
const MAX_PLAYERS = 32;
const SINGLE_INSTANCE_LIMIT = 12;

interface GameInstance {
    playerIds: string[];
    round: Round;
    placements?: Placements;
}

interface InstanceState {
    kind: 'game-instances';
    instances: GameInstance[];
    finished: boolean;
}

export function instanceState(round: Round): InstanceState | null {
    const data = round.data;
    return typeof data === 'object' && data !== null && 'kind' in data && data.kind === 'game-instances'
        ? data as InstanceState : null;
}

function validateRoster(ids: readonly string[]): void {
    if (ids.length > MAX_PLAYERS || new Set(ids).size !== ids.length) {
        throw new Error('Mini-games support up to 32 different players.');
    }
}

function partition(groups: string[][], count: number): string[][] {
    const instances = Array.from({ length: count }, () => [] as string[]);
    for (const group of [...groups].sort((a, b) => b.length - a.length)) {
        const smallest = instances.reduce((best, item) => item.length < best.length ? item : best);
        smallest.push(...group);
    }
    if (instances.some((ids) => ids.length < 2 || ids.length > SINGLE_INSTANCE_LIMIT)) {
        throw new Error('These teams cannot fit into four balanced mini-game instances.');
    }
    return instances;
}

function wrapInstances(gameId: string, instances: GameInstance[]): Round {
    return {
        id: crypto.randomUUID(), gameId,
        participantIds: instances.flatMap((instance) => instance.playerIds),
        data: { kind: 'game-instances', instances, finished: false } satisfies InstanceState
    };
}

/** Split large tournament rosters while keeping ordinary two-player partners together. */
export function createTournamentRound(game: GamePlugin, players: Player[]): Round {
    const ids = players.map((player) => player.id);
    if (SOCIAL_GAMES.has(game.id) || ids.length <= SINGLE_INSTANCE_LIMIT) {
        return game.createRound(ids, game.mode === 'Teams' ? gameSides(players) : undefined);
    }
    validateRoster(ids);
    const groups = new Map<string, string[]>();
    for (const player of players) {
        const key = player.teamId ?? player.id;
        groups.set(key, [...(groups.get(key) ?? []), player.id]);
    }
    if (game.id === 'festive-fighters' && ids.length % 2 !== 0) {
        throw new Error('Automatic fighter matches need an even player count. Use match setup to leave one player waiting.');
    }
    const instanceGroups = game.id === 'festive-fighters'
        ? Array.from({ length: ids.length / 2 }, (_, index) => ids.slice(index * 2, index * 2 + 2))
        : [...groups.values()].flatMap((group) => group.length <= 2 ? [group] : group.map((id) => [id]));
    return wrapInstances(game.id, partition(instanceGroups, Math.ceil(ids.length / 8)).map((playerIds) => {
        const roster = players.filter((player) => playerIds.includes(player.id));
        return { playerIds, round: game.createRound(playerIds, game.mode === 'Teams' ? gameSides(roster) : undefined) };
    }));
}

export function createSelectedTournamentRound(game: GamePlugin, players: Player[], playerIds: string[]): Round {
    if (new Set(playerIds).size !== playerIds.length) throw new Error('Select each player only once.');
    if (playerIds.length < 2) throw new Error('Select at least two players.');
    const connected = players.filter((player) => player.connected && playerIds.includes(player.id));
    if (connected.length !== playerIds.length) throw new Error('A selected player disconnected. Choose the participants again.');
    if (game.playerCount !== undefined && playerIds.length !== game.playerCount) {
        throw new Error(`${game.name} needs exactly ${game.playerCount} connected players. Choose another game if needed.`);
    }
    const round = createTournamentRound(game, connected);
    return { ...round, participantIds: round.participantIds ?? playerIds };
}

function update(round: Round, instances: GameInstance[]): { round: Round; points: number; placements?: Placements } {
    const finished = instances.every((instance) => instance.placements !== undefined);
    const next = { ...round, data: { kind: 'game-instances', instances, finished } satisfies InstanceState };
    // Independent placements are scored in the lifecycle, not merged into competition ranks.
    return { round: next, points: 0, ...(finished ? { placements: instances.flatMap((instance) => instance.placements!) } : {}) };
}

export function withGameInstances(game: GamePlugin): GamePlugin {
    if (SOCIAL_GAMES.has(game.id)) return game;
    function InstancesView(props: PlayerGameProps): React.ReactNode {
        const data = instanceState(props.round);
        if (!data) return createElement(game.PlayerView, props);
        const index = data.instances.findIndex((instance) => instance.playerIds.includes(props.playerId));
        const instance = data.instances[index];
        if (!instance) return <p>Wait for the next game in the lobby.</p>;
        if (instance.placements) return <p role="status">Your instance has finished. Waiting for the other games.</p>;
        return <section aria-label="Your mini-game instance">
            <p className="hint">{instance.playerIds.length} players in your instance. Every instance awards its own placement points.</p>
            {createElement(game.PlayerView, {
                ...props, round: instance.round,
                ...(props.players ? { players: props.players.filter((player) => instance.playerIds.includes(player.id)) } : {})
            })}
        </section>;
    }
    return {
        ...game,
        PlayerView: InstancesView,
        createRound: (ids, teams) => {
            if (ids.length <= SINGLE_INSTANCE_LIMIT) return game.createRound(ids, teams);
            validateRoster(ids);
            const count = Math.ceil(ids.length / 8);
            let rosters: string[][];
            if (teams) {
                rosters = Array.from({ length: count }, () => []);
                for (const team of teams) team.forEach((id, index) => { rosters[index % count]!.push(id); });
            } else {
                if (game.id === 'festive-fighters' && ids.length % 2 !== 0) {
                    throw new Error('Automatic fighter matches need an even player count. Use match setup to leave one player waiting.');
                }
                const groups = game.id === 'festive-fighters'
                    ? Array.from({ length: ids.length / 2 }, (_, index) => ids.slice(index * 2, index * 2 + 2))
                    : ids.map((id) => [id]);
                rosters = partition(groups, count);
            }
            return wrapInstances(game.id, rosters.map((playerIds) => ({
                playerIds, round: game.createRound(playerIds, teams?.map((team) => team.filter((id) => playerIds.includes(id))))
            })));
        },
        addPlayer: (round, playerId) => instanceState(round) ? round : game.addPlayer(round, playerId),
        playerRound: (round, playerId) => {
            const data = instanceState(round);
            if (!data) return game.playerRound?.(round, playerId) ?? round;
            const instance = data.instances.find((item) => item.playerIds.includes(playerId));
            const instances = instance ? [{
                ...instance, round: game.playerRound?.(instance.round, playerId) ?? instance.round
            }] : [];
            return { ...round, data: { ...data, instances } };
        },
        play: (round, playerId, action) => {
            const data = instanceState(round);
            if (!data) return game.play(round, playerId, action);
            if (data.finished) return null;
            const index = data.instances.findIndex((instance) => instance.playerIds.includes(playerId));
            const instance = data.instances[index];
            if (!instance || instance.placements) return null;
            const result = game.play(instance.round, playerId, action);
            if (!result) return null;
            const instances = [...data.instances];
            instances[index] = { ...instance, round: result.round, ...(result.placements ? { placements: result.placements } : {}) };
            return update(round, instances);
        },
        tick: (round, now) => {
            const data = instanceState(round);
            if (!data) return game.tick?.(round, now) ?? null;
            if (data.finished) return null;
            const instances = data.instances.map((instance) => {
                if (instance.placements) return instance;
                const result = game.tick?.(instance.round, now);
                return result ? { ...instance, round: result.round, ...(result.placements ? { placements: result.placements } : {}) } : instance;
            });
            return instances.some((instance, index) => instance !== data.instances[index]) ? update(round, instances) : null;
        }
    };
}
