import { configureStore } from '@reduxjs/toolkit';
import { setupListeners } from '@reduxjs/toolkit/query/react';
import { themeProviderSlice } from './slices/themeProvider';
import { userDataSlice } from './slices/elements/userData';
import { lobbySlice } from '@/tournament/slice';
import { previewSlice } from '@/tournament/preview';

/** Global metadata store to be used across all pages in the same browser memory instance. */
export const store = configureStore({
    'reducer': {
        'themeProvider': themeProviderSlice.reducer,
        'userData': userDataSlice.reducer,
        'lobby': lobbySlice.reducer,
        'preview': previewSlice.reducer
    }
});

// Integrate RTK query into the store, in a react optimized mode
setupListeners(store.dispatch);

/** Shape of the global redux store. */
export type RootState = ReturnType<typeof store.getState>;
