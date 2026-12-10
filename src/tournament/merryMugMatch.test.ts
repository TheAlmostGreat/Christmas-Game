import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { merryMugMatch } from './merryMugMatch';
import { playPreview, startPreview } from './preview';
import type { Round } from './types';

interface Face { eyes: number; nose: number; smile: number }
function match(round: Round, id: string, face: Face): Round {
    for (const [i, key] of (['eyes', 'nose', 'smile'] as const).entries()) {
        const target = { x: [-3, 0, 3][i]!, z: 2.5 - face[key] / 2 };
        let current = (round.data as { positions: Record<string, { x: number; z: number }> }).positions[id]!;
        for (const point of [{ x: current.x, z: 3.5 }, { x: target.x, z: 3.5 }, target]) {
            while (Math.hypot(point.x - current.x, point.z - current.z) > 0.001) {
                const distance = Math.hypot(point.x - current.x, point.z - current.z);
                const step = Math.min(1.4, distance) / distance;
                round = merryMugMatch.play(round, id, { type: 'move', x: current.x + (point.x - current.x) * step, z: current.z + (point.z - current.z) * step })!.round;
                current = (round.data as { positions: Record<string, { x: number; z: number }> }).positions[id]!;
            }
        }
        round = merryMugMatch.play(round, id, { type: 'feature', lane: i, value: face[key] })!.round;
    }
    return round;
}

describe('Merry Mug Match', () => {
    it('renders the feature lanes as an arena instead of sliders', () => {
        const round = merryMugMatch.createRound(['one', 'two']);
        const markup = renderToStaticMarkup(createElement(merryMugMatch.PlayerView, { round, playerId: 'one', send: vi.fn() }));
        expect(markup).toContain('Mug match:');
        expect(markup).not.toContain('type="range"');
        expect(markup).toMatch(/<div class="party-arena"[^>]*role="application"[^>]*><\/div>/);
    });
    it('accepts 2–12 different players', () => {
        expect(() => merryMugMatch.createRound(['one'])).toThrow('2 to 12');
        expect(() => merryMugMatch.createRound(['one', 'one'])).toThrow('2 to 12');
        expect(() => merryMugMatch.createRound(Array.from({ length: 13 }, (_, i) => `${i}`))).toThrow('2 to 12');
        expect(merryMugMatch.createRound(Array.from({ length: 12 }, (_, i) => `${i}`))).toBeDefined();
    });

    it('validates submissions and awards the closest match only once', () => {
        let round = merryMugMatch.createRound(['one', 'two', 'three']);
        const target = (round.data as { target: { eyes: number; nose: number; smile: number } }).target;
        expect(merryMugMatch.play(round, 'spectator', { type: 'lock' })).toBeNull();
        expect(merryMugMatch.play(round, 'one', { type: 'move', x: NaN, z: 0 })).toBeNull();
        expect(merryMugMatch.play(round, 'one', { type: 'move', x: 5, z: -5 })).toBeNull();
        expect(merryMugMatch.play(round, 'one', { type: 'feature', lane: 0, value: 10 })).toBeNull();
        expect(merryMugMatch.play(round, 'one', target)).toBeNull();
        round = match(round, 'one', target);
        const first = merryMugMatch.play(round, 'one', { type: 'lock' })!;
        expect(first.awards).toBeUndefined();
        round = first.round;
        expect(merryMugMatch.play(round, 'one', { type: 'lock' })).toBeNull();
        round = match(round, 'two', { ...target, eyes: target.eyes === 10 ? 9 : target.eyes + 1 });
        round = merryMugMatch.play(round, 'two', { type: 'lock' })!.round;
        round = match(round, 'three', target);
        const result = merryMugMatch.play(round, 'three', { type: 'lock' })!;
        expect(result.awards).toEqual({ one: 2, three: 2 });
        expect(result.placements).toEqual([[['one'], ['three']], [['two']]]);
        expect(merryMugMatch.play(result.round, 'two', target)).toBeNull();
    });

    it('finishes in local preview with computer players', () => {
        const preview = startPreview('merry-mug-match');
        const result = playPreview(preview, { type: 'lock' });
        expect(result.round!.data).toHaveProperty('finished', true);
        expect([3, 4, 5, 6]).toContain(result.score);
    });

    it('lets preview bots reach extreme feature values without stalling', () => {
        for (const random of [0, 0.999]) {
            const spy = vi.spyOn(Math, 'random').mockReturnValue(random);
            try {
                const preview = startPreview('merry-mug-match');
                const result = playPreview(preview, { type: 'lock' });
                expect(result.round!.data).toHaveProperty('finished', true);
            } finally { spy.mockRestore(); }
        }
    });
});
