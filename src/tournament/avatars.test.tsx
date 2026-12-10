import { renderToStaticMarkup } from 'react-dom/server';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { avatars, isAvatarId } from './avatars';
import { AvatarPortrait, avatarPortraitSource } from './AvatarPortrait';
import { addAvatarFigure, type FigureBlock } from './avatarFigure';
import { PartyArena } from './PartyArena';

describe('character artwork', () => {
    afterEach(() => { vi.unstubAllEnvs(); });

    it('renders a distinct accessible portrait for each persisted avatar, including both Julias', () => {
        const pictures = avatars.map(({ id, name }) => {
            expect(isAvatarId(id)).toBe(true);
            const svg = renderToStaticMarkup(<AvatarPortrait avatarId={id} />);
            expect(svg.includes(`aria-label="${name}"`) || svg.includes(`alt="${name}"`)).toBe(true);
            return svg.replace(`aria-label="${name}"`, '');
        });
        expect(new Set(pictures).size).toBe(12);
        expect(avatars.find((avatar) => avatar.id === 'julia-1')?.name).toBe('Julia B');
        expect(avatars.find((avatar) => avatar.id === 'julia-2')?.name).toBe('Julia E');
        expect(renderToStaticMarkup(<AvatarPortrait avatarId={null} />)).toContain('No avatar');
    });

    it('gives each avatar distinct block features for people and penguins', () => {
        for (const kind of ['person', 'penguin'] as const) {
            const figures = avatars.map(({ id }) => {
                const blocks: unknown[][] = [];
                const add: FigureBlock = (...args) => { blocks.push(args); };
                addAvatarFigure(add, id, kind);
                return JSON.stringify(blocks);
            });
            expect(new Set(figures).size).toBe(12);
        }
    });

    it('shows the player portrait alongside their arena marker', () => {
        const html = renderToStaticMarkup(<PartyArena label="Arena" playerId="p" actors={[{ id: 'p', x: 0, z: 0 }]}
            players={[{ id: 'p', name: 'Pat', score: 0, connected: true, avatarId: 'lauren' }]} />);
        expect(html).toContain('alt="Lauren"');
        expect(html).toContain('(you)');
    });

    it('uses the deployment base path for portrait artwork', () => {
        vi.stubEnv('BASE_URL', '/Christmas-Game/');
        const html = renderToStaticMarkup(<AvatarPortrait avatarId="harry" />);
        expect(html).toContain('/Christmas-Game/avatars/harry.png');
    });

    it('uses an available portrait image for every character', () => {
        vi.stubEnv('BASE_URL', '/Christmas-Game/');
        for (const { id, name } of avatars) {
            const source = avatarPortraitSource(id);
            expect(source).toBe(`/Christmas-Game/avatars/${id}.png`);
            expect(existsSync(resolve('public/avatars', `${id}.png`))).toBe(true);
            expect(renderToStaticMarkup(<AvatarPortrait avatarId={id} />)).toContain(`alt="${name}"`);
        }
    });
});
