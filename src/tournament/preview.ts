import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import { getGame } from './games';
import type { Round } from './types';

export const PREVIEW_PLAYER_ID = 'local-preview-player';

export interface PreviewState {
    round: Round | null;
    score: number;
}

const initialState: PreviewState = { round: null, score: 0 };

export function startPreview(gameId: string): PreviewState {
    return { round: getGame(gameId).createRound([PREVIEW_PLAYER_ID]), score: 0 };
}

export function playPreview(state: PreviewState, action: unknown): PreviewState {
    if (!state.round) return state;
    const result = getGame(state.round.gameId).play(state.round, PREVIEW_PLAYER_ID, action);
    if (!result) return state;
    const score = state.score + result.points;
    if (!Number.isSafeInteger(result.points) || !Number.isSafeInteger(score)) {
        throw new Error('The game produced an invalid score.');
    }
    return { round: result.round, score };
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
