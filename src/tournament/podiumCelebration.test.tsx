import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import FinalPodium from './FinalPodium';
import type { Player } from './types';

const player = (id: string, name: string, avatarId: Player['avatarId']): Player =>
    ({ id, name, avatarId, score: 0, connected: true });

describe('podium celebrations', () => {
    afterEach(() => { vi.unstubAllEnvs(); });

    it('renders each teammate using their own jumping sprite and keeps their names and score accessible', () => {
        vi.stubEnv('BASE_URL', '/game/');
        const html = renderToStaticMarkup(<FinalPodium standings={[{
            id: 'team', rank: 1, score: 12,
            members: [player('a', 'Alice', 'harry'), player('b', 'Bob', 'julia-2')]
        }]} />);
        expect(html).toContain('Alice &amp; Bob');
        expect(html).toContain('#1');
        expect(html).toContain('12 points');
        expect(html).toContain('class="final-podium-celebration" aria-hidden="true"');
        expect(html.match(/class="final-podium-sprite"/g)).toHaveLength(2);
        expect(html.match(/\/game\/sprites\/lobby-characters\.png/g)).toHaveLength(2);
        expect(html).toContain('background-position-y:0');
        expect(html).toContain('background-position-y:-576px');
    });

    it('handles a solo player without an avatar', () => {
        const html = renderToStaticMarkup(<FinalPodium standings={[{
            id: 'solo', rank: 2, score: 1, members: [player('s', 'Sam', null)]
        }]} />);
        expect(html).toContain('Sam');
        expect(html).toContain('1 point');
        expect(html).toContain('final-podium-placeholder');
        expect(html).not.toContain('final-podium-sprite');
    });
});
