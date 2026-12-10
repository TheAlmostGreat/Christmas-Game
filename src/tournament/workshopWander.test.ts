import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { solveFloor, workshopWander } from './workshopWander';
import { startPreview, tickPreview } from './preview';

interface Explorer { floor: number; position: number; boxes: number[]; moves: number; revision: number }
interface WanderTestState { explorers: Record<string, Explorer>; deadline: number; nextBotMove: number; finished: boolean }

describe('Workshop Wander', () => {
    it('renders the spatial maze with keyboard movement instructions', () => {
        const round = workshopWander.createRound(['one', 'two']);
        const markup = renderToStaticMarkup(createElement(workshopWander.PlayerView, { round, playerId: 'one', send: vi.fn() }));
        expect(markup).toContain('Workshop maze');
        expect(markup).toContain('arrow keys');
        expect(markup).toMatch(/<div class="party-arena"[^>]*role="application"[^>]*><\/div>/);
    });
    it('validates moves, resets stuck floors, and can solve every floor', () => {
        expect(() => workshopWander.createRound(['one'])).toThrow('2 to 12');
        expect(() => workshopWander.createRound(['one', 'one'])).toThrow('2 to 12');
        let round = workshopWander.createRound(['one', 'two']);
        expect(workshopWander.play(round, 'one', { revision: 1, direction: 'right' })).toBeNull();
        expect(workshopWander.play(round, 'spectator', { revision: 0, direction: 'right' })).toBeNull();
        expect(workshopWander.play(round, 'one', { revision: 0, direction: 'up' })).toBeNull();
        round = workshopWander.play(round, 'one', { revision: 0, direction: 'right' })!.round;
        let explorer = (round.data as WanderTestState).explorers['one']!;
        round = workshopWander.play(round, 'one', { revision: explorer.revision, direction: 'reset' })!.round;
        expect((round.data as WanderTestState).explorers['one']!.position).toBe(20);
        let awards: Record<string, number> | undefined;
        for (let moves = 0; moves < 100; moves++) {
            explorer = (round.data as WanderTestState).explorers['one']!;
            if (explorer.floor === 3) break;
            const direction = solveFloor(explorer);
            expect(direction).not.toBeNull();
            const result = workshopWander.play(round, 'one', { revision: explorer.revision, direction })!;
            round = result.round;
            awards = result.awards;
        }
        expect((round.data as WanderTestState).explorers['one']!.floor).toBe(3);
        expect(awards).toEqual({ one: 5 });
        expect(workshopWander.tick!(round, Date.now() + 100_000)).toBeNull();
    });

    it('scores progress at the time limit', () => {
        let round = workshopWander.createRound(['one', 'two']);
        round = workshopWander.play(round, 'one', { revision: 0, direction: 'right' })!.round;
        const result = workshopWander.tick!(round, (round.data as WanderTestState).deadline)!;
        expect(result.awards).toEqual({ one: 5 });
        expect(result.placements).toEqual([[['one']], [['two']]]);
    });

    it('moves local preview bots over time rather than completing instantly', () => {
        vi.useFakeTimers();
        try {
            let preview = startPreview('workshop-wander');
            const initial = preview.round!.data as WanderTestState;
            expect(initial.finished).toBe(false);
            vi.setSystemTime(initial.nextBotMove);
            preview = tickPreview(preview, initial.nextBotMove);
            const next = preview.round!.data as WanderTestState;
            expect(next.explorers['preview-bot-1']!.moves).toBe(1);
            expect(next.explorers['local-preview-player']!.moves).toBe(0);
            for (let i = 0; i < 50 && !(preview.round!.data as WanderTestState).finished; i++) {
                const now = (preview.round!.data as WanderTestState).nextBotMove;
                vi.setSystemTime(now);
                preview = tickPreview(preview, now);
            }
            expect((preview.round!.data as WanderTestState).finished).toBe(true);
        } finally { vi.useRealTimers(); }
    });
});
