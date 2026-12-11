import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { presentPop, type PopState } from './presentPop';
import { playPreview, PREVIEW_BOT_IDS, PREVIEW_PLAYER_ID, startPreview, tickPreview, type PreviewState } from './preview';

const state = (preview: PreviewState): PopState => preview.round!.data as PopState;

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(10_000); });
afterEach(() => { vi.useRealTimers(); });

describe('Present Pop local preview timing', () => {
    it('keeps every gift browsable for six seconds, including after human movement', () => {
        let preview = startPreview('present-pop');
        const deadline = state(preview).deadline;
        expect(state(preview).available).toHaveLength(4);
        expect(state(preview).picks).toEqual({});
        const current = state(preview).cursors[PREVIEW_PLAYER_ID]!;
        preview = playPreview(preview, { type: 'step', turn: 0, direction: current === 3 ? -1 : 1 });
        expect(state(preview).cursors[PREVIEW_PLAYER_ID]).not.toBe(current);
        expect(state(preview).picks).toEqual({});
        vi.setSystemTime(deadline - 4_001);
        preview = tickPreview(preview, Date.now());
        expect(state(preview).available).toHaveLength(4);
        expect(state(preview).picks).toEqual({});
        for (const id of PREVIEW_BOT_IDS.slice(0, 3)) {
            expect(presentPop.previewBotAction!(preview.round!, id)).toBeNull();
        }
    });

    it('wakes bots after browsing even without human input and still autoassigns at ten seconds', () => {
        let preview = startPreview('present-pop');
        const deadline = state(preview).deadline;
        vi.setSystemTime(deadline - 4_000);
        preview = tickPreview(preview, Date.now());
        expect(state(preview).picks[PREVIEW_PLAYER_ID]).toBeUndefined();
        expect(Object.keys(state(preview).picks)).toHaveLength(3);
        expect(state(preview).available).toHaveLength(1);
        expect(state(preview).deadline).toBe(deadline);
        expect(state(preview).phase).toBe('grabbing');
        expect(tickPreview(preview, Date.now())).toBe(preview);
        vi.setSystemTime(deadline);
        preview = tickPreview(preview, Date.now());
        expect(state(preview).phase).toBe('exploding');
        expect(new Set(Object.values(state(preview).picks)).size).toBe(4);
        expect(state(preview).picks[PREVIEW_PLAYER_ID]).toBeDefined();
    });

    it('reopens the browse interval every round and finishes automatically without a human action', () => {
        let preview = startPreview('present-pop');
        let freshRounds = 0;
        for (let step = 0; step < 30 && state(preview).phase !== 'finished'; step++) {
            const data = state(preview);
            if (data.phase === 'grabbing' && data.previewBotsPending) {
                freshRounds++;
                expect(Object.keys(data.picks)).toHaveLength(0);
                expect(data.available).toHaveLength(data.safe.length);
                expect(tickPreview(preview, data.deadline - 4_001)).toBe(preview);
                vi.setSystemTime(data.deadline - 4_000);
            } else {
                vi.setSystemTime(data.deadline);
            }
            preview = tickPreview(preview, Date.now());
        }
        expect(freshRounds).toBeGreaterThan(1);
        expect(state(preview).phase).toBe('finished');
        expect(state(preview).safe).toHaveLength(1);
    });

    it('does not add preview wake-up ticks to hosted rounds', () => {
        const round = presentPop.createRound(['one', 'two', 'three', 'four']);
        expect(presentPop.tick!(round, (round.data as PopState).deadline - 4_000)).toBeNull();
    });
});
