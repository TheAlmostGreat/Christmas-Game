import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import NorthPoleLobby, { lobbyJoystickInput } from './NorthPoleLobby';
import { LobbyCharacter } from './LobbyCharacter';
import { avatars } from './avatars';
import type { Player } from './types';

const player: Player = { id: 'a', name: 'A', connected: true, score: 7, avatarId: 'harry' };
const players = [player];
describe('North Pole lobby rendering', () => {
    it('maps joystick axes and neutral to lobby controls', () => {
        expect(lobbyJoystickInput(-.8, -.7)).toEqual({ left: true, right: false, jump: true });
        expect(lobbyJoystickInput(.8, .8)).toEqual({ left: false, right: true, jump: false });
        expect(lobbyJoystickInput(.3, -.3)).toEqual({ left: false, right: false, jump: false });
    });
    afterEach(() => { vi.unstubAllEnvs(); });
    it('renders the supplied sprite with its synchronized jump pose, podium, and deployment base path', () => {
        vi.stubEnv('BASE_URL', '/Christmas-Game/');
        const markup = renderToStaticMarkup(<NorthPoleLobby players={players} positions={{ a: { x: 200, y: 100, facing: -1, moving: true, grounded: false } }} playerId="a" send={vi.fn()} />);
        expect(markup).toContain('/Christmas-Game/north-pole-lobby.svg');
        expect(markup).toContain('lobby-sprite jumping facing-left');
        expect(markup).toContain('/Christmas-Game/sprites/lobby-characters.png');
        expect(markup).not.toContain('lobby-rig');
        expect(markup).toContain('translate3d(200px, -100px, 0)');
        expect(markup).toContain('14 pts');
    });

    it('shows the local player portrait above the waiting room, not another player portrait', () => {
        const markup = renderToStaticMarkup(<NorthPoleLobby players={[...players,
            { id: 'b', name: 'Bea', connected: true, score: 0, avatarId: 'lauren' }]}
            positions={{}} playerId="b" send={vi.fn()} />);
        expect(markup).toContain('alt="Lauren"');
        expect(markup).toContain('YOUR CHARACTER');
        expect(markup).not.toContain('alt="Harry"');
        expect(markup.indexOf('alt="Lauren"')).toBeLessThan(markup.indexOf('North Pole waiting room'));
    });

    it('shows the shared team score including a teammate outside the waiting room', () => {
        const first = { ...player, teamId: 'team' };
        const second = { ...player, id: 'b', name: 'Bea', score: 3, teamId: 'team' };
        const markup = renderToStaticMarkup(<NorthPoleLobby players={[first]} scorePlayers={[first, second]} positions={{}} send={vi.fn()} />);
        expect(markup).toContain('10 pts');
        expect(markup).not.toContain('7 pts');
    });

    it('does not show a selected character for the host or an unknown player', () => {
        for (const props of [{}, { playerId: 'unknown' }]) {
            const markup = renderToStaticMarkup(<NorthPoleLobby players={players} positions={{}} send={vi.fn()} {...props} />);
            expect(markup).not.toContain('Your selected character');
            expect(markup).toContain('North Pole waiting room');
        }
    });

    it('shows joystick controls alongside the podium and tiebreak offer', () => {
        const markup = renderToStaticMarkup(<NorthPoleLobby players={players} positions={{}} playerId="a" send={vi.fn()}
            podium={<p>Final podium</p>} fightOffer={{ opponentName: 'Bea', accepted: false, onAccept: vi.fn() }}>
            <p>Lobby content</p>
        </NorthPoleLobby>);
        expect(markup).toContain('Lobby movement joystick');
        expect(markup).toContain('Final podium');
        expect(markup).toContain('Fight?');
        expect(markup).toContain('Tied with Bea');
        expect(markup).toContain('Lobby content');
    });

    it('maps all twelve avatars to distinct sprite rows and preserves standing and running poses', () => {
        const sprites = avatars.map(({ id }) => renderToStaticMarkup(<LobbyCharacter avatarId={id} position={{ x: 0, y: 0 }} />));
        expect(new Set(sprites).size).toBe(12);
        for (const sprite of sprites) expect(sprite).toContain('lobby-sprite standing facing-right');
        const running = renderToStaticMarkup(<LobbyCharacter avatarId="chris" position={{ x: 0, y: 0, grounded: true, moving: true }} />);
        expect(running).toContain('lobby-sprite running facing-right');
        expect(running).toContain('background-position-y:-480px');
    });

    it('uses a neutral placeholder for restored players without a chosen avatar', () => {
        const markup = renderToStaticMarkup(<NorthPoleLobby players={[{ ...player, avatarId: null }]}
            positions={{}} playerId="a" send={vi.fn()} />);
        expect(markup).toContain('No avatar');
        expect(markup).toContain('lobby-character-placeholder');
        expect(markup).not.toContain('sprites/lobby-characters.png');
    });
});
