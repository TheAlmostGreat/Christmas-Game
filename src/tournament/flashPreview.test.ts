import { describe, expect, it, vi } from 'vitest';
import { hexHops } from './hexHops';
import { iceBump } from './iceBump';
import { playPreview, PREVIEW_PLAYER_ID, startPreview } from './preview';
import type { GamePlugin, Round } from './types';

vi.mock('./games', async () => {
    const { hexHops: hex } = await import('./hexHops');
    const { iceBump: ice } = await import('./iceBump');
    return { getGame: (id: string) => id === hex.id ? hex : ice };
});

describe.each([iceBump, hexHops])('$name preview integration', (game: GamePlugin) => {
    it('completes actual local preview with three bots', () => {
        for (let match = 0; match < 8; match++) {
            let preview = startPreview(game.id);
            expect(preview.round!.data).toMatchObject({ finished: false, turn: 0, current: 0, order: [PREVIEW_PLAYER_ID, 'preview-bot-1', 'preview-bot-2', 'preview-bot-3'] });
            for (let moves = 0; moves < 50; moves++) {
                const data = preview.round!.data as { order: string[]; current: number; finished: boolean };
                if (data.finished) break;
                expect(data.order[data.current]).toBe(PREVIEW_PLAYER_ID);
                const action = game.previewBotAction!(preview.round!, PREVIEW_PLAYER_ID);
                expect(action).not.toBeNull();
                preview = playPreview(preview, action);
            }
            expect(preview.round!.data).toMatchObject({ finished: true });
            expect(preview.score).toBeGreaterThan(0);
        }
    });
});

describe('preview after the human is eliminated', () => {
    const order = [PREVIEW_PLAYER_ID, 'preview-bot-1', 'preview-bot-2', 'preview-bot-3'];
    it('lets the remaining Ice Bump bots finish without another human action', () => {
        const round: Round = { id: 'ice', gameId: iceBump.id, data: {
            order, current: 0, turn: 0, finished: false, winners: [],
            players: {
                [PREVIEW_PLAYER_ID]: { x: 80, y: 50, alive: true },
                'preview-bot-1': { x: 50, y: 20, alive: true }, 'preview-bot-2': { x: 20, y: 50, alive: true },
                'preview-bot-3': { x: 50, y: 80, alive: true }
            }
        } };
        const preview = playPreview({ round, score: 0 }, { turn: 0, direction: 2, power: 3 });
        expect(preview.round!.data).toMatchObject({ finished: true, players: { [PREVIEW_PLAYER_ID]: { alive: false } } });
        expect(preview.score).toBe(1);
    });
    it('lets the remaining Hex Hops bots finish after the human is trapped', () => {
        const round: Round = { id: 'hex', gameId: hexHops.id, data: {
            order, current: 0, turn: 0, finished: false, winners: [], fallen: [8, 9, 14, 17, 18],
            players: {
                [PREVIEW_PLAYER_ID]: { position: 12, alive: true },
                'preview-bot-1': { position: 0, alive: true }, 'preview-bot-2': { position: 4, alive: true },
                'preview-bot-3': { position: 24, alive: true }
            }
        } };
        const preview = playPreview({ round, score: 0 }, { turn: 0, tile: 13 });
        expect(preview.round!.data).toMatchObject({ finished: true, players: { [PREVIEW_PLAYER_ID]: { alive: false } } });
        expect(preview.score).toBe(1);
    });
});
