import { Children, isValidElement } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { HostRecallControl, JeopardyHostPanel } from './JeopardyHostPanel';
import { createJeopardy, JeopardyBoard } from './jeopardy';
import type { JeopardyState } from './jeopardy';
import type { Player } from './types';

vi.mock('./jeopardy', async (importOriginal) => {
    const original = await importOriginal<typeof import('./jeopardy')>();
    return { ...original, JeopardyBoard: () => <div>Host board</div> };
});

function findElement(node: ReactNode, type: ReactElement['type']): ReactElement | undefined {
    for (const child of Children.toArray(node)) {
        if (!isValidElement<{ children?: ReactNode }>(child)) continue;
        if (child.type === type) return child;
        const found = findElement(child.props.children, type);
        if (found) return found;
    }
    return undefined;
}

describe('Jeopardy host panel', () => {
    const players: Player[] = [
        { id: 'a', name: 'Alice', score: 0, connected: true, avatarId: null, teamId: 'red' },
        { id: 'b', name: 'Bob', score: 0, connected: true, avatarId: null, teamId: 'blue' }
    ];

    it('shows team scores and forwards host actions to the board between minigames', () => {
        const initial = createJeopardy();
        const state = {
            ...initial,
            teams: initial.teams.map((team, index) => ({ ...team, score: index * 100 - 100 }))
        };
        const onAction = vi.fn();
        const panel = JeopardyHostPanel({ state, players, onAction, onRecall: vi.fn(), roundActive: false });
        const html = renderToStaticMarkup(panel);
        for (const team of state.teams) {
            expect(html).toContain(team.name);
            expect(html).toContain(`${team.score} points`);
        }
        expect(html).toContain('Alice');
        expect(html).toContain('Bob');
        expect(html).toContain('Host board');
        expect(html).toContain('Christmas off locations');
        expect(html).toContain('Christmas offs in round 1');
        expect(html).toContain('Christmas offs in round 2');
        expect(html.match(/Set round [12] Christmas offs/g)).toHaveLength(2);
        expect(html.match(/Shuffle round [12] Christmas offs/g)).toHaveLength(2);
        for (const [index, categories] of state.boards.entries()) {
            for (const category of categories) {
                for (const clue of category.clues.filter((item) => state.christmasOffClueIds.includes(item.id))) {
                    expect(html).toContain(`Round ${index + 1}: ${category.name} — ${clue.value}`);
                }
            }
        }
        expect(html).toContain('Paste a Jeopardy category');
        expect(html).toContain('Paste the entire Jeopardy board');
        expect(html).toContain('Entire board text');
        expect(html).toContain('Replace entire board');
        expect(html).toContain('question | answer');
        expect(html).toContain('aria-label="Edit Jeopardy board"');
        expect(html).toContain('Category name');
        expect(html).toContain('Question text');
        expect(html).toContain('Answer text');
        expect(html).toContain('Save question and answer');
        expect(html.match(/Set score/g)).toHaveLength(4);
        expect(html).not.toContain('End minigame and recall');

        const board = findElement(panel, JeopardyBoard);
        expect(isValidElement<{ state: JeopardyState; isHost: boolean; onAction: (action: unknown) => void }>(board)).toBe(true);
        if (!isValidElement<{ state: JeopardyState; isHost: boolean; onAction: (action: unknown) => void }>(board)) throw new Error('Board not found');
        expect(board.props.state).toBe(state);
        expect(board.props.isHost).toBe(true);
        const action = { type: 'test-action' };
        board.props.onAction(action);
        expect(onAction).toHaveBeenCalledWith(action);
    });

    it('hides the board while a minigame is active and recalls without a scoring action', () => {
        const onAction = vi.fn();
        const onRecall = vi.fn();
        const panel = JeopardyHostPanel({ state: createJeopardy(), players, onAction, onRecall, roundActive: true });
        const html = renderToStaticMarkup(panel);
        expect(html).not.toContain('Host board');
        expect(findElement(panel, JeopardyBoard)).toBeUndefined();
        expect(html).toContain('End minigame and recall everyone without points');
        expect(html.match(/Set score/g)).toHaveLength(4);

        const control = HostRecallControl({ onRecall, roundActive: true });
        const button = findElement(control, 'button');
        if (!isValidElement<{ onClick: () => void }>(button)) throw new Error('Recall button not found');
        button.props.onClick();
        expect(onRecall).toHaveBeenCalledOnce();
        expect(onAction).not.toHaveBeenCalled();
        expect(HostRecallControl({ onRecall, roundActive: false })).toBeNull();
    });
});
