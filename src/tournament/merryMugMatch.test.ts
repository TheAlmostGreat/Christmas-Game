import { describe, expect, it } from 'vitest';
import { merryMugMatch } from './merryMugMatch';
import { playPreview, startPreview } from './preview';

describe('Merry Mug Match', () => {
    it('accepts 2–12 different players', () => {
        expect(() => merryMugMatch.createRound(['one'])).toThrow('2 to 12');
        expect(() => merryMugMatch.createRound(['one', 'one'])).toThrow('2 to 12');
        expect(() => merryMugMatch.createRound(Array.from({ length: 13 }, (_, i) => `${i}`))).toThrow('2 to 12');
        expect(merryMugMatch.createRound(Array.from({ length: 12 }, (_, i) => `${i}`))).toBeDefined();
    });

    it('validates submissions and awards the closest match only once', () => {
        let round = merryMugMatch.createRound(['one', 'two', 'three']);
        const target = (round.data as { target: { eyes: number; nose: number; smile: number } }).target;
        expect(merryMugMatch.play(round, 'spectator', target)).toBeNull();
        expect(merryMugMatch.play(round, 'one', { ...target, eyes: NaN })).toBeNull();
        expect(merryMugMatch.play(round, 'one', { ...target, nose: 11 })).toBeNull();
        const first = merryMugMatch.play(round, 'one', target)!;
        expect(first.awards).toBeUndefined();
        round = first.round;
        expect(merryMugMatch.play(round, 'one', target)).toBeNull();
        round = merryMugMatch.play(round, 'two', { ...target, eyes: target.eyes === 10 ? 9 : target.eyes + 1 })!.round;
        const result = merryMugMatch.play(round, 'three', target)!;
        expect(result.awards).toEqual({ one: 2, three: 2 });
        expect(merryMugMatch.play(result.round, 'two', target)).toBeNull();
    });

    it('finishes in local preview with computer players', () => {
        const preview = startPreview('merry-mug-match');
        const target = (preview.round!.data as { target: { eyes: number; nose: number; smile: number } }).target;
        const result = playPreview(preview, target);
        expect(result.round!.data).toHaveProperty('finished', true);
        expect([2, 5]).toContain(result.score);
    });
});
