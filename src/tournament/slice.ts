import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Tournament } from './types';

interface LobbyState {
    role: 'host' | 'player' | null;
    code: string;
    status: string;
    tournament: Tournament | null;
    error: string;
}

const initialState: LobbyState = { role: null, code: '', status: '', tournament: null, error: '' };

export const lobbySlice = createSlice({
    name: 'lobby',
    initialState,
    reducers: {
        setLobby: (state, action: PayloadAction<{ role: 'host' | 'player'; code: string }>) => {
            state.role = action.payload.role;
            state.code = action.payload.code;
            state.error = '';
        },
        setStatus: (state, action: PayloadAction<string>) => { state.status = action.payload; },
        setTournament: (state, action: PayloadAction<Tournament>) => { state.tournament = action.payload; },
        setError: (state, action: PayloadAction<string>) => { state.error = action.payload; },
        clearLobby: () => initialState
    }
});

export const { setLobby, setStatus, setTournament, setError, clearLobby } = lobbySlice.actions;
