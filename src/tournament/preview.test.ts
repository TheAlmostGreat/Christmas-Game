import { describe, expect, it } from 'vitest';
import { games } from './games';
import { playPreview, PREVIEW_PLAYER_ID, startPreview } from './preview';
import type { SliceState } from './gingerbreadSlice';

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
        const preview = startPreview('gingerbread-slice');
        let result = preview;
        for (let i = 0; i < 3; i++) {
            const team = (result.round!.data as SliceState).teams.find((item) => item.players.includes(PREVIEW_PLAYER_ID))!;
            result = playPreview(result, { stage: team.stage, type: 'lock' });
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
