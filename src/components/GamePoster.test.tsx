import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import GamePoster from './GamePoster';

describe('GamePoster', () => {
    it('renders distinct decorative artwork and accessible labels for every game', () => {
        const games = [
            ['holiday-quiz', 'Holiday Quiz', 'Free-for-all'],
            ['2048', '2048', 'Free-for-all'],
            ['snowflake-steps', 'Snowflake Steps', 'Free-for-all'],
            ['present-relay', 'Present Relay', '2v2'],
            ['lantern-lookout', 'Lantern Lookout', '1v3'],
            ['ice-bump', 'Ice Bump', 'Free-for-all'],
            ['hex-hops', 'Hex Hops', 'Free-for-all'],
            ['sleigh-sort', 'Sleigh Sort', 'Free-for-all'],
            ['chameleon', 'Chameleon', 'Free-for-all'],
            ['ice-chipper', 'Ice Chipper', 'Free-for-all'],
            ['penguin-whack', 'Penguin Whack', 'Free-for-all'],
        ] as const;
        const scenes = new Set<string>();
        for (const [gameId, name, mode] of games) {
            const html = renderToStaticMarkup(<button><GamePoster gameId={gameId} name={name} mode={mode} /></button>);
            expect(html).toContain(name);
            expect(html).toContain(mode);
            expect(html).toContain('aria-hidden="true"');
            expect(html.split('<button')).toHaveLength(2);
            scenes.add(/<svg[\s\S]*?<\/svg>/.exec(html)![0]);
        }
        expect(scenes.size).toBe(games.length);
    });

    it('keeps unknown games readable with fallback artwork', () => {
        const html = renderToStaticMarkup(<GamePoster gameId="new-game" name="New Game" mode="Team" />);
        expect(html).toContain('New Game');
        expect(html).toContain('Team');
        expect(html).toContain('<svg');
    });
});
