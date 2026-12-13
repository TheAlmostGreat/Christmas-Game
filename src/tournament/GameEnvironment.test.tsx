import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { games } from './games';
import { GameBriefing, GameInstructions, scheduleInstructionDismiss, useGameEnvironment, withGameEnvironment } from './GameEnvironment';
import { shouldSnow } from '../components/Snowfall';
import type { PlayerGameProps } from './types';

describe('Christmas environments', () => {
    it('provides the round seed and theme to arena views without changing their actions', () => {
        function View({ playerId }: PlayerGameProps): React.ReactNode {
            const { theme, seed } = useGameEnvironment();
            return <button data-seed={seed}>{theme}:{playerId}</button>;
        }
        const Wrapped = withGameEnvironment(View);
        const seed = Array.from({ length: 100 }, (_, i) => `round-${i}`).find(shouldSnow)!;
        const props = { round: { id: seed, gameId: 'gingerbread-slice', data: {} }, playerId: 'partner', send: vi.fn() };
        const html = renderToStaticMarkup(<Wrapped {...props} />);
        expect(html).toContain('data-environment="kitchen"');
        expect(html).toContain(`data-seed="${seed}"`);
        expect(html).toContain('kitchen:partner');
        expect(html).toContain('snowfall__flake');
        expect(renderToStaticMarkup(<Wrapped {...props} />)).toBe(html);
    });

    it('decorates every registered game, including social games, without changing its round', () => {
        for (const game of games) {
            const ids = Array.from({ length: game.playerCount ?? (game.id === 'holiday-rooms' ? 6 : 4) }, (_, i) => `player-${i}`);
            const round = game.createRound(ids);
            const before = structuredClone(round);
            const View = game.PlayerView;
            const html = renderToStaticMarkup(<View round={game.playerRound?.(round, ids[0]!) ?? round} playerId={ids[0]!} send={vi.fn()} />);
            expect(html, game.id).toContain('data-environment=');
            if (game.id === 'garland-gauntlet') {
                expect(html).toContain('data-environment="ice"');
                expect(html).toContain('Christmas ice floes');
            }
            if (game.id === 'solstice-sled') {
                expect(html).toContain('data-environment="forest"');
                expect(html).toContain('Christmas mountain slope');
            }
            expect(round, game.id).toEqual(before);
        }
    });
});


describe('game instructions', () => {
    it('shows an I\'m ready checkbox in every game briefing', () => {
        for (const game of games) {
            const html = renderToStaticMarkup(<GameBriefing name={game.name} {...(game.instructions ? { instructions: game.instructions } : {})}
                readyCount={1} total={3} ready={false} onReady={vi.fn()} />);
            expect(html, game.id).toContain('type="checkbox"');
            expect(html).toContain('I&#x27;m ready');
            expect(html).toContain('1 of 3 players ready');
        }
    });

    it('renders the title and instructions for every registered game', () => {
        for (const game of games) {
            expect(game.instructions, game.id).toBeTruthy();
            const html = renderToStaticMarkup(<GameInstructions name={game.name} {...(game.instructions ? { instructions: game.instructions } : {})} />);
            expect(html).toMatch(/^<button type="button" class="game-instructions"/);
            expect(html).toContain('class="game-instructions__panel"');
            expect(html).toContain(game.name);
            expect(html).toContain('Tap to dismiss');
        }
    });

    it('dismisses after five seconds and cancels the timer on cleanup', () => {
        vi.useFakeTimers();
        try {
            const dismiss = vi.fn();
            const cancel = scheduleInstructionDismiss(dismiss);
            vi.advanceTimersByTime(4_999);
            expect(dismiss).not.toHaveBeenCalled();
            vi.advanceTimersByTime(1);
            expect(dismiss).toHaveBeenCalledOnce();
            cancel();
            const cancelNext = scheduleInstructionDismiss(dismiss);
            cancelNext();
            vi.advanceTimersByTime(5_000);
            expect(dismiss).toHaveBeenCalledOnce();
        } finally {
            vi.useRealTimers();
        }
    });
});
