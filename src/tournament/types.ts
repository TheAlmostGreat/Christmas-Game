import type { ComponentType } from 'react';
import type { AvatarId } from './avatars';
import type { LobbyPosition } from './lobbyPhysics';
import type { JeopardyState } from './jeopardy';

export interface Player {
    id: string;
    name: string;
    score: number;
    connected: boolean;
    avatarId: AvatarId | null;
    teamId?: string;
}

/** Ordered ties; each entry represents one competitor (a player or a game team). */
export type Placements = string[][][];

export interface Round {
    id: string;
    gameId: string;
    data: unknown;
    /** A host-selected roster; players outside it remain in the waiting room. */
    participantIds?: string[];
}

export interface Tournament {
    players: Player[];
    jeopardy?: JeopardyState;
    gameId: string;
    round: Round | null;
    /** Upcoming games, including the selected or currently running game. */
    gameOrder?: string[];
    lobbyPositions?: Record<string, LobbyPosition>;
    lobbyTime?: number;
    results?: { placements: Placements; endsAt: number; instances?: Placements[] };
    /** Instructions shown before a round is created; the round starts once every listed player is ready. */
    briefing?: { gameId: string; playerIds: string[]; ready: string[] };
    finalPodium?: { id: string; playerIds: string[]; accepted: string[] };
}

export interface PlayerGameProps {
    round: Round;
    playerId: string;
    send: (action: unknown) => void;
    preview?: boolean;
    player?: Player;
    players?: readonly Player[];
    hostClockOffset?: number;
    tiebreak?: boolean;
}

export interface GamePlugin {
    id: string;
    name: string;
    instructions?: string | string[];
    mode?: '1v1' | '2v2' | '1v3' | 'Teams';
    manualOnly?: boolean;
    playerCount?: number;
    /** Total seats, including computer players, used for local test mode when playerCount is not fixed. */
    previewPlayerCount?: number;
    createRound: (playerIds: string[], teams?: string[][]) => Round;
    createPreviewRound?: (playerIds: string[]) => Round;
    addPlayer: (round: Round, playerId: string) => Round;
    playerRound?: (round: Round, playerId: string) => Round;
    play: (round: Round, playerId: string, action: unknown) => { round: Round; points: number; awards?: Record<string, number>; placements?: Placements | undefined } | null;
    tick?: (round: Round, now: number) => { round: Round; awards?: Record<string, number>; placements?: Placements | undefined } | null;
    previewBotAction?: (round: Round, playerId: string) => unknown;
    /** Let local test bots act on clock ticks even when the round itself does not change. */
    previewBotsActOnTick?: boolean;
    PlayerView: ComponentType<PlayerGameProps>;
}

