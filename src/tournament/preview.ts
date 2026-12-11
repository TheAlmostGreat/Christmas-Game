import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { getGame } from './games';
import { placementPoints } from './scoring';
import type { Placements, Round } from './types';

export const PREVIEW_PLAYER_ID = 'local-preview-player';
export const PREVIEW_BOT_IDS = Array.from({ length: 11 }, (_, index) => `preview-bot-${index + 1}`);

export interface PreviewState {
    round: Round | null;
    score: number;
}

const initialState: PreviewState = { round: null, score: 0 };

function previewPoints(placements: Placements | undefined, gameId: string): number {
    let rank = 1;
    for (const tie of placements ?? []) {
        if (tie.some((competitor) => competitor.includes(PREVIEW_PLAYER_ID))) return placementPoints(rank, gameId);
        rank += tie.length;
    }
    return 0;
}

export function startPreview(gameId: string): PreviewState {
    const game = getGame(gameId);
    if (game.manualOnly) throw new Error('This game requires a hosted lobby.');
    const seats = game.playerCount ?? game.previewPlayerCount;
    if (seats !== undefined && (seats > PREVIEW_BOT_IDS.length + 1
        || (seats > 1 && !game.previewBotAction))) throw new Error('This game cannot be tested locally without enough computer players.');
    const playerIds = seats ? [PREVIEW_PLAYER_ID, ...PREVIEW_BOT_IDS.slice(0, seats - 1)] : [PREVIEW_PLAYER_ID];
    return advanceBots({ round: (game.createPreviewRound ?? game.createRound)(playerIds), score: 0 });
}

function applyAction(state: PreviewState, playerId: string, action: unknown): PreviewState {
    if (!state.round) return state;
    const result = getGame(state.round.gameId).play(state.round, playerId, action);
    if (!result) return state;
    const score = state.score + previewPoints(result.placements, result.round.gameId);
    if (!Number.isSafeInteger(result.points) || !Number.isSafeInteger(score)) {
        throw new Error('The game produced an invalid score.');
    }
    return { round: result.round, score };
}

function advanceBots(state: PreviewState): PreviewState {
    let next = state;
    for (let moves = 0; moves < 100; moves++) {
        if (!next.round) return next;
        const game = getGame(next.round.gameId);
        let moved = false;
        for (const id of PREVIEW_BOT_IDS.slice(0, Math.max(0, (game.playerCount ?? game.previewPlayerCount ?? 1) - 1))) {
            const action = game.previewBotAction?.(next.round, id);
            if (action === null || action === undefined) continue;
            const updated = applyAction(next, id, action);
            if (updated === next) throw new Error('The preview bot made an invalid move.');
            next = updated;
            moved = true;
            break;
        }
        if (!moved) return next;
    }
    throw new Error('The preview bots made too many moves.');
}

export function playPreview(state: PreviewState, action: unknown): PreviewState {
    const next = applyAction(state, PREVIEW_PLAYER_ID, action);
    return next === state ? state : advanceBots(next);
}
export function tickPreview(state: PreviewState, now: number): PreviewState {
    if (!state.round) return state;
    const game = getGame(state.round.gameId);
    const result = game.tick?.(state.round, now);
    if (!result) return game.previewBotsActOnTick ? advanceBots(state) : state;
    const score = state.score + previewPoints(result.placements, result.round.gameId);
    if (!Number.isSafeInteger(score)) throw new Error('The game produced an invalid score.');
    return advanceBots({ round: result.round, score });
}
export const previewSlice = createSlice({
    name: 'preview',
    initialState,
    reducers: {
        setPreview: (_state, action: PayloadAction<PreviewState>) => action.payload,
        clearPreview: () => initialState
    }
});

export const { setPreview, clearPreview } = previewSlice.actions;
