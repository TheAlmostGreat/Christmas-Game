import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { avatars } from '@/tournament/avatars';
import AvatarSelector from './AvatarSelector';

describe('home character selector', () => {
    it('requires a character and shows no portrait before selection', () => {
        const html = renderToStaticMarkup(<AvatarSelector avatarId={null} onChange={() => undefined} />);
        expect(html).toContain('for="avatar"');
        expect(html).toContain('required=""');
        expect(html).toContain('Select a character');
        expect(html).not.toContain('avatar-selection-portrait');
    });

    it('shows the selected character portrait, including saved selections', () => {
        for (const { id, name } of avatars) {
            const html = renderToStaticMarkup(<AvatarSelector avatarId={id} onChange={() => undefined} />);
            expect(html).toContain(`value="${id}" selected=""`);
            expect(html).toContain(`avatars/${id}.png`);
            expect(html).toContain(`alt="${name}"`);
        }
    });
});
