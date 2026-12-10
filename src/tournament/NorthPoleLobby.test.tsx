import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import NorthPoleLobby from './NorthPoleLobby';
import type { Player } from './types';

const players: Player[] = [{ id: 'a', name: 'A', connected: true, score: 7, avatarId: 'harry' }];
describe('North Pole lobby rendering', () => {
    afterEach(() => { vi.unstubAllEnvs(); });
    it('renders a full body with its synchronized jump pose, podium, and base-prefixed scenery', () => {
        vi.stubEnv('BASE_URL', '/Christmas-Game/');
        const markup = renderToStaticMarkup(<NorthPoleLobby players={players} positions={{ a: { x: 200, y: 100, facing: -1, moving: true, grounded: false } }} playerId="a" send={vi.fn()} />);
        expect(markup).toContain('/Christmas-Game/north-pole-lobby.svg');
        expect(markup).toContain('lobby-rig jumping facing-left');
        expect(markup).toContain('lobby-rig-arm');
        expect(markup).toContain('lobby-rig-leg');
        expect(markup).toContain('bottom:156px');
        expect(markup).toContain('7 pts');
    });
});
