import { afterEach, describe, expect, it, vi } from 'vitest';
import { games } from './games';
import { playPreview, PREVIEW_PLAYER_ID, startPreview, tickPreview } from './preview';
import type { SliceState } from './gingerbreadSlice';
import { CUT_RESULTS_MS } from './gingerbreadSlice';

afterEach(() => { vi.useRealTimers(); });

describe('local game preview', () => {
    it('starts every previewable game for a local player', () => {
        for (const game of games.filter((item) => !item.manualOnly)) {
            const preview = startPreview(game.id);
            expect(preview.round?.gameId).toBe(game.id);
            expect(preview.score).toBe(0);
            expect(game.addPlayer(preview.round!, PREVIEW_PLAYER_ID)).toBe(preview.round);
        }
    });

    it('does not preview games that require a hosted lobby', () => {
        expect(() => startPreview('holiday-rooms')).toThrow('requires a hosted lobby');
    });

    it('applies game actions and keeps scores separate between restarts', () => {
        vi.useFakeTimers();
        const preview = startPreview('gingerbread-slice');
        let result = preview;
        for (let i = 0; i < 3; i++) {
            result = playPreview(result, { stage: (result.round!.data as SliceState).stage, type: 'lock' });
            if (i < 2) {
                vi.advanceTimersByTime(CUT_RESULTS_MS);
                result = tickPreview(result, Date.now());
            }
        }
        expect(result).not.toBe(preview);
        expect(result.score).toBe(6);
        expect(playPreview(result, { stage: 3, type: 'lock' })).toBe(result);
        expect(startPreview('gingerbread-slice').score).toBe(0);
    });

    it('does not apply actions without a round', () => {
        const preview = { round: null, score: 0 };
        expect(playPreview(preview, 'left')).toBe(preview);
    });
});
