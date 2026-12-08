import type { ComponentType } from 'react';
import type { AvatarId } from './avatars';

export interface Player {
    id: string;
    name: string;
    score: number;
    connected: boolean;
    avatarId: AvatarId | null;
}

export interface Round {
    id: string;
    gameId: string;
    data: unknown;
}

export interface Tournament {
    players: Player[];
    gameId: string;
    round: Round | null;
}

export interface PlayerGameProps {
    round: Round;
    playerId: string;
    send: (action: unknown) => void;
    preview?: boolean;
    player?: Player;
}

export interface GamePlugin {
    id: string;
    name: string;
    createRound: (playerIds: string[]) => Round;
    addPlayer: (round: Round, playerId: string) => Round;
    play: (round: Round, playerId: string, action: unknown) => { round: Round; points: number } | null;
    PlayerView: ComponentType<PlayerGameProps>;
}

