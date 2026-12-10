import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Snowfall, { shouldSnow } from './Snowfall';

describe('Snowfall', () => {
    it('chooses weather consistently with roughly 40% of round seeds snowy', () => {
        const seeds = Array.from({ length: 1000 }, (_, index) => `round-${index}`);
        const choices = seeds.map(shouldSnow);
        expect(seeds.map(shouldSnow)).toEqual(choices);
        expect(choices.filter(Boolean).length).toBeGreaterThan(350);
        expect(choices.filter(Boolean).length).toBeLessThan(450);
    });

    it('renders decorative flakes only when the seeded weather is enabled', () => {
        const snowySeed = Array.from({ length: 100 }, (_, index) => `round-${index}`).find(shouldSnow)!;
        const clearSeed = Array.from({ length: 100 }, (_, index) => `round-${index}`).find((seed) => !shouldSnow(seed))!;
        const html = renderToStaticMarkup(<Snowfall seed={snowySeed} />);
        expect(html).toContain('aria-hidden="true"');
        expect(html).toContain('snowfall__flake');
        expect(renderToStaticMarkup(<Snowfall seed={snowySeed} enabled={false} />)).toBe('');
        expect(renderToStaticMarkup(<Snowfall seed={clearSeed} />)).toBe('');
        expect(renderToStaticMarkup(<Snowfall seed={snowySeed} />)).toBe(html);
    });
});
