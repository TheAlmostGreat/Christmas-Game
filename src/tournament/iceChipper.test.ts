import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { iceChipper, ICE_TAPS, READY_MS, ROUND_MS, type ChipperState } from './iceChipper';
import { playPreview, PREVIEW_PLAYER_ID, startPreview, tickPreview } from './preview';

const data = (round: { data: unknown }): ChipperState => round.data as ChipperState;

describe('Ice Chipper', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(10_000); });
    afterEach(() => { vi.useRealTimers(); });

    it('validates players and accepts cumulative, rate-limited taps only while the clock runs', () => {
        for (const ids of [['one'], ['one', 'one'], Array.from({ length: 13 }, (_, i) => `${i}`)]) {
            expect(() => iceChipper.createRound(ids)).toThrow('2 to 12');
        }
        const round = iceChipper.createRound(['one', 'two']);
        expect(data(round)).toMatchObject({ hits: { one: 0, two: 0 }, startsAt: 10_000 + READY_MS, endsAt: 10_000 + READY_MS + ROUND_MS });
        expect(iceChipper.play(round, 'one', { hits: 1 })).toBeNull();
        vi.setSystemTime(10_000 + READY_MS + 1_000);
        for (const action of [null, {}, { hits: 1.5 }, { hits: 0 }, { hits: '3' }]) expect(iceChipper.play(round, 'one', action)).toBeNull();
        expect(iceChipper.play(round, 'outsider', { hits: 1 })).toBeNull();
        const capped = iceChipper.play(round, 'one', { hits: 199 })!.round;
        expect(data(capped).hits['one']).toBe(15);
        expect(iceChipper.play(capped, 'one', { hits: 15 })).toBeNull();
        expect(iceChipper.play(capped, 'one', { hits: 10 })).toBeNull();
        vi.setSystemTime(10_000 + READY_MS + ROUND_MS);
        expect(iceChipper.play(capped, 'one', { hits: 20 })).toBeNull();
    });

    it('ends as soon as an iceberg is smashed and ranks the rest by ice remaining', () => {
        const initial = iceChipper.createRound(['one', 'two', 'three']);
        const round = { ...initial, data: { ...data(initial), hits: { one: 150, two: 199, three: 150 } } };
        vi.setSystemTime(10_000 + READY_MS + 30_000);
        const result = iceChipper.play(round, 'two', { hits: ICE_TAPS })!;
        expect(data(result.round)).toMatchObject({ finished: true, winners: ['two'], hits: { two: ICE_TAPS } });
        expect(result.placements).toEqual([[['two']], expect.arrayContaining([['one'], ['three']])]);
        expect(iceChipper.play(result.round, 'one', { hits: 151 })).toBeNull();
        expect(iceChipper.tick!(result.round, Date.now() + ROUND_MS)).toBeNull();
    });

    it('finishes when the global timer expires', () => {
        const initial = iceChipper.createRound(['one', 'two']);
        const round = { ...initial, data: { ...data(initial), hits: { one: 120, two: 80 } } };
        expect(iceChipper.tick!(round, data(round).endsAt - 1)).toBeNull();
        const result = iceChipper.tick!(round, data(round).endsAt)!;
        expect(data(result.round)).toMatchObject({ finished: true, winners: ['one'], finishedAt: data(round).endsAt });
        expect(result.placements).toEqual([[['one']], [['two']]]);
    });

    it('completes local preview with computer choppers', () => {
        let preview = startPreview('ice-chipper');
        let taps = 0;
        for (let i = 0; i < 700 && !data(preview.round!).finished; i++) {
            vi.advanceTimersByTime(100);
            preview = tickPreview(preview, Date.now());
            if (Date.now() >= data(preview.round!).startsAt && i % 2 === 0) preview = playPreview(preview, { hits: ++taps });
        }
        const final = data(preview.round!);
        expect(final.finished).toBe(true);
        expect(final.winners).toEqual([PREVIEW_PLAYER_ID]);
        expect(Object.values(final.hits).filter((hits) => hits > 0).length).toBe(6);
    });
});
