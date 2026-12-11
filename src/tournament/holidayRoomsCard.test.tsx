import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HolidayRoomsCard, holidayRooms, holidayRoomsAdmin } from './holidayRooms';
import type { Round } from './types';

describe('Holiday Rooms cards', () => {
    it.each([
        ['festive', 'green', 'different rooms'],
        ['mischief', 'red', 'same room']
    ] as const)('shows a %s role card with its objective and bonus', (team, color, objective) => {
        const card = { name: 'Secret role', team, goal: 'travel' } as const;
        const html = renderToStaticMarkup(<HolidayRoomsCard card={card} />);
        expect(html).toContain(`holiday-role-card--${team}`);
        expect(html).toContain(color);
        expect(html).toContain('Secret role');
        expect(html).toContain(objective);
        expect(html).toContain('Change rooms at least once.');
    });

    it.each(['festive', 'mischief'] as const)('does not disclose the role or objectives on a %s color share', (team) => {
        const html = renderToStaticMarkup(<HolidayRoomsCard card={{ name: 'Secret role', team, goal: 'travel' }} colorOnly />);
        expect(html).toContain(`holiday-role-card--${team}`);
        expect(html).toContain('Color only');
        expect(html).not.toContain('Secret role');
        expect(html).not.toContain('Team objective');
        expect(html).not.toContain('Change rooms');
    });

    it('renders the dealt card in the player view', () => {
        const ids = ['a', 'b', 'c', 'd', 'e', 'f'];
        const round = holidayRoomsAdmin(holidayRooms.createRound(ids), {
            type: 'start',
            settings: { rounds: 1, minutes: 0, exchange: 1, sharing: 'both', leadership: 'vote' }
        }).round;
        const playerRound: Round = holidayRooms.playerRound!(round, 'a');
        const self = (playerRound.data as { self: { card: { name: string; team: string } } }).self;
        const View = holidayRooms.PlayerView;
        const html = renderToStaticMarkup(<View round={playerRound} playerId="a" send={vi.fn()} />);
        expect(html).toContain(`holiday-role-card--${self.card.team}`);
        expect(html).toContain(self.card.name);
        expect(html).toContain('Show / hide color');
        expect(html).toContain('Show / hide role');
    });
});
