import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createJeopardy, jeopardyAdmin, jeopardyPlayerAction, jeopardyPlayerState, JeopardyBoard } from './jeopardy';

function ordinaryBoard(): ReturnType<typeof createJeopardy> {
    return { ...createJeopardy(), christmasOffClueIds: [] };
}

describe('Christmas Jeopardy', () => {
    it('imports all board and final content atomically without changing statuses, scores or special positions', () => {
        let state = ordinaryBoard();
        const id = state.boards[0][0]!.clues[0]!.id;
        state = jeopardyAdmin(state, { type: 'select', clueId: id });
        state = jeopardyAdmin(state, { type: 'reveal' });
        state = jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: true });
        state = jeopardyAdmin(state, { type: 'close' });
        const text = `${Array.from({ length: 12 }, (_, i) => `Category ${i + 1}\n${Array.from({ length: 5 }, (_, j) => `Question ${i + 1}-${j + 1} | Answer ${i + 1}-${j + 1}`).join('\n')}`).join('\n')}\nFinal category\nFinal question | Final answer`;
        expect(() => jeopardyAdmin(state, { type: 'import-board', text: 'incomplete' })).toThrow();
        const imported = jeopardyAdmin(state, { type: 'import-board', text });
        expect(imported.boards[0][0]!.clues[0]).toMatchObject({ id, used: true, answerRevealed: true, value: 100, question: 'Question 1-1', answer: 'Answer 1-1' });
        expect(imported.boards[1][5]!.clues[4]).toMatchObject({ question: 'Question 12-5', answer: 'Answer 12-5', value: 1000 });
        expect(imported.final).toMatchObject({ category: 'Final category', question: 'Final question', answer: 'Final answer' });
        expect(imported.teams).toBe(state.teams);
        expect(imported.christmasOffClueIds).toBe(state.christmasOffClueIds);
        expect(jeopardyPlayerState(imported).boards[1][5]!.clues[4]!.answer).toBe('');
        expect(jeopardyPlayerState(imported).final.answer).toBe('');
        const selected = jeopardyAdmin(imported, { type: 'select', clueId: imported.boards[0][0]!.clues[1]!.id });
        expect(() => jeopardyAdmin(selected, { type: 'import-board', text })).toThrow();
        expect(jeopardyPlayerAction(imported, 'p1', { type: 'import-board', text })).toBe(imported);
    });

    it('restores a used clue without reversing scores and hides its answer again', () => {
        let state = ordinaryBoard();
        const id = state.boards[0][0]!.clues[0]!.id;
        state = jeopardyAdmin(state, { type: 'select', clueId: id });
        state = jeopardyAdmin(state, { type: 'reveal' });
        state = jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: true });
        state = jeopardyAdmin(state, { type: 'close' });
        const host = renderToStaticMarkup(<JeopardyBoard state={state} isHost onAction={vi.fn()} />);
        expect(host).toContain('restore used question');
        state = jeopardyAdmin(state, { type: 'restore-clue', clueId: id });
        expect(state.boards[0][0]!.clues[0]).toMatchObject({ used: false, answerRevealed: false });
        expect(state.teams[0]!.score).toBe(100);
        expect(jeopardyPlayerState(state).boards[0][0]!.clues[0]!.answer).toBe('');
        expect(jeopardyAdmin(state, { type: 'restore-clue', clueId: id })).toBe(state);
        state = jeopardyAdmin(state, { type: 'select', clueId: id });
        expect(state.selectedClueId).toBe(id);
    });

    it('shuffles remaining Christmas offs to new unused clues while preserving played events and counts', () => {
        let state = createJeopardy();
        const first = state.christmasOffClueIds[0]!;
        state = jeopardyAdmin(state, { type: 'select', clueId: first });
        expect(() => jeopardyAdmin(state, { type: 'shuffle-christmas-offs', round: 1 })).toThrow();
        state = jeopardyAdmin(state, { type: 'christmas-off-cancel' });
        const before = state.christmasOffClueIds.filter((id) => id.startsWith('1-'));
        const other = state.christmasOffClueIds.filter((id) => id.startsWith('2-'));
        state = jeopardyAdmin(state, { type: 'shuffle-christmas-offs', round: 1 });
        const after = state.christmasOffClueIds.filter((id) => id.startsWith('1-'));
        expect(after).toHaveLength(4);
        expect(after).toContain(first);
        expect(after.filter((id) => before.includes(id))).toEqual([first]);
        expect(state.christmasOffClueIds.filter((id) => id.startsWith('2-'))).toEqual(other);
        expect(jeopardyPlayerState(state).christmasOffClueIds).toEqual([]);
        expect(jeopardyPlayerAction(state, 'p1', { type: 'shuffle-christmas-offs', round: 1 })).toBe(state);
        state = jeopardyAdmin(state, { type: 'set-christmas-off-count', round: 1, count: 30 });
        expect(jeopardyAdmin(state, { type: 'shuffle-christmas-offs', round: 1 }).christmasOffClueIds).toHaveLength(34);
    });

    it('switches between boards without resetting played clues, scores or Christmas offs', () => {
        let state = ordinaryBoard();
        const id = state.boards[0][0]!.clues[0]!.id;
        state = jeopardyAdmin(state, { type: 'select', clueId: id });
        expect(jeopardyAdmin(state, { type: 'set-round', round: 2 })).toBe(state);
        state = jeopardyAdmin(state, { type: 'close' });
        const before = state;
        state = jeopardyAdmin(state, { type: 'set-round', round: 2 });
        expect(state.round).toBe(2);
        expect(state.boards).toBe(before.boards);
        expect(state.teams).toBe(before.teams);
        expect(state.christmasOffClueIds).toBe(before.christmasOffClueIds);
        state = jeopardyAdmin(state, { type: 'set-round', round: 1 });
        expect(state.boards[0][0]!.clues[0]!.used).toBe(true);
        expect(renderToStaticMarkup(<JeopardyBoard state={state} isHost onAction={vi.fn()} />)).toContain('Switch to round 2');
        expect(renderToStaticMarkup(<JeopardyBoard state={jeopardyPlayerState(state)} isHost={false} onAction={vi.fn()} />)).not.toContain('Switch to round 2');
        expect(jeopardyPlayerAction(state, 'p1', { type: 'set-round', round: 2 })).toBe(state);
    });

    it('defaults to four distinct Christmas offs per board and lets only the host change each count', () => {
        let state = createJeopardy();
        const ids = (round: number): string[] => state.boards[round - 1]!.flatMap((category) => category.clues)
            .filter((clue) => state.christmasOffClueIds.includes(clue.id)).map((clue) => clue.id);
        const second = ids(2);
        expect(ids(1)).toHaveLength(4);
        expect(second).toHaveLength(4);
        expect(new Set(state.christmasOffClueIds).size).toBe(8);
        state = jeopardyAdmin(state, { type: 'set-christmas-off-count', round: 1, count: 8 });
        expect(ids(1)).toHaveLength(8);
        expect(ids(2)).toEqual(second);
        state = jeopardyAdmin(state, { type: 'set-christmas-off-count', round: 1, count: 0 });
        expect(ids(1)).toHaveLength(0);
        expect(ids(2)).toEqual(second);
        state = jeopardyAdmin(state, { type: 'set-christmas-off-count', round: 2, count: 30 });
        expect(ids(2)).toHaveLength(30);
        expect(new Set(state.christmasOffClueIds).size).toBe(30);
        for (const count of [-1, 31, 1.5, NaN, '4']) {
            expect(() => jeopardyAdmin(state, { type: 'set-christmas-off-count', round: 1, count })).toThrow();
        }
        expect(() => jeopardyAdmin(state, { type: 'set-christmas-off-count', round: 3, count: 4 })).toThrow();
        expect(jeopardyPlayerState(state).christmasOffClueIds).toEqual([]);
        state = jeopardyAdmin(state, { type: 'set-player-team', playerId: 'p1', teamId: 'red' });
        expect(jeopardyPlayerAction(state, 'p1', { type: 'set-christmas-off-count', round: 1, count: 30 })).toBe(state);
    });

    it('preserves consumed Christmas offs and ordinary played clues when changing a live board', () => {
        let state = createJeopardy();
        const special = state.christmasOffClueIds[0]!;
        state = jeopardyAdmin(state, { type: 'select', clueId: special });
        expect(() => jeopardyAdmin(state, { type: 'set-christmas-off-count', round: 1, count: 0 })).toThrow();
        state = jeopardyAdmin(state, { type: 'christmas-off-cancel' });
        const ordinary = state.boards[0].flatMap((category) => category.clues).find((clue) => !state.christmasOffClueIds.includes(clue.id))!;
        state = jeopardyAdmin(state, { type: 'select', clueId: ordinary.id });
        state = jeopardyAdmin(state, { type: 'close' });
        expect(() => jeopardyAdmin(state, { type: 'set-christmas-off-count', round: 1, count: 0 })).toThrow('played');
        expect(() => jeopardyAdmin(state, { type: 'set-christmas-off-count', round: 1, count: 30 })).toThrow();
        state = jeopardyAdmin(state, { type: 'set-christmas-off-count', round: 1, count: 29 });
        expect(state.christmasOffClueIds).toContain(special);
        expect(state.christmasOffClueIds).not.toContain(ordinary.id);
        state = jeopardyAdmin(state, { type: 'set-christmas-off-count', round: 1, count: 1 });
        expect(state.christmasOffClueIds.filter((id) => id.startsWith('1-'))).toEqual([special]);
        const id = state.boards[0][0]!.clues[0]!.id;
        const edited = jeopardyAdmin(state, { type: 'edit-clue', clueId: id, question: 'Edited', answer: 'Answer' });
        expect(edited.christmasOffClueIds).toBe(state.christmasOffClueIds);
        state = jeopardyAdmin(state, { type: 'next-round' });
        expect(() => jeopardyAdmin(state, { type: 'set-christmas-off-count', round: 1, count: 4 })).toThrow();
    });

    it('overrides team totals in any phase without changing player results or locked wagers', () => {
        let state = ordinaryBoard();
        const final = state.final;
        state = jeopardyAdmin(state, { type: 'override-team-score', teamId: 'red', score: -250 });
        expect(state.teams[0]!.score).toBe(-250);
        expect(state.final).toBe(final);
        for (const score of [NaN, Infinity, 1.5, Number.MAX_SAFE_INTEGER + 1, '500']) {
            expect(() => jeopardyAdmin(state, { type: 'override-team-score', teamId: 'red', score })).toThrow();
        }
        expect(() => jeopardyAdmin(state, { type: 'override-team-score', teamId: 'missing', score: 100 })).toThrow();
        state = jeopardyAdmin(state, { type: 'next-round' });
        state = jeopardyAdmin(state, { type: 'next-round' });
        state = jeopardyAdmin(state, { type: 'override-team-score', teamId: 'blue', score: 500 });
        expect(state.teams[1]!.score).toBe(500);
        expect(jeopardyPlayerAction(state, 'p1', { type: 'override-team-score', teamId: 'red', score: 5000 })).toBe(state);
    });

    it('edits category and clue text without replaying clues, changing points, or revealing hidden answers', () => {
        let state = ordinaryBoard();
        const id = state.boards[0][0]!.clues[0]!.id;
        state = jeopardyAdmin(state, { type: 'select', clueId: id });
        state = jeopardyAdmin(state, { type: 'edit-clue', clueId: id, question: ' A revised question ', answer: ' A revised answer ' });
        expect(state.selectedClueId).toBe(id);
        expect(jeopardyPlayerState(state).boards[0][0]!.clues[0]).toMatchObject({ question: 'A revised question', answer: '' });
        state = jeopardyAdmin(state, { type: 'close' });
        const clue = state.boards[0][0]!.clues[0]!;
        state = jeopardyAdmin(state, { type: 'edit-category', round: 1, category: 0, name: ' New category ' });
        state = jeopardyAdmin(state, { type: 'edit-clue', clueId: id, question: 'Another question', answer: 'Another answer' });
        expect(state.boards[0][0]!.name).toBe('New category');
        expect(state.boards[0][0]!.clues[0]).toEqual({ ...clue, question: 'Another question', answer: 'Another answer' });
        expect(state.boards[0][0]!.clues[0]!.used).toBe(true);
        expect(state.teams.every((team) => team.score === 0)).toBe(true);
        expect(jeopardyPlayerState(state).boards[0][0]!.clues[0]!.answer).toBe('');
        state = jeopardyAdmin(state, { type: 'edit-clue', clueId: 'final', question: 'Final revised', answer: 'Final answer revised' });
        expect(state.final).toMatchObject({ question: 'Final revised', answer: 'Final answer revised', phase: 'wager' });
        expect(jeopardyPlayerState(state).final.answer).toBe('');
        expect(() => jeopardyAdmin(state, { type: 'edit-clue', clueId: id, question: '', answer: 'Answer' })).toThrow();
        expect(() => jeopardyAdmin(state, { type: 'edit-clue', clueId: id, question: 'Question', answer: 'x'.repeat(201) })).toThrow();
        expect(() => jeopardyAdmin(state, { type: 'edit-clue', clueId: 'missing', question: 'Question', answer: 'Answer' })).toThrow();
        expect(() => jeopardyAdmin(state, { type: 'edit-category', round: 1, category: 0, name: ' ' })).toThrow();
    });

    it('rejects awards that would overflow an overridden team score', () => {
        let state = ordinaryBoard();
        state = jeopardyAdmin(state, { type: 'select', clueId: state.boards[0][0]!.clues[0]!.id });
        state = jeopardyAdmin(state, { type: 'reveal' });
        state = jeopardyAdmin(state, { type: 'override-team-score', teamId: 'red', score: Number.MAX_SAFE_INTEGER });
        expect(() => jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: true })).toThrow('supported range');
        expect(state.correctTeamId).toBeNull();
    });

    it('creates distinct teams and two complete boards with unique clues and correct values', () => {
        const state = createJeopardy();
        expect(state.teams.map((team) => team.id)).toEqual(['red', 'blue', 'green', 'orange']);
        expect(new Set(state.teams.map((team) => team.name)).size).toBe(4);
        const clues = state.boards.flatMap((board, round) => {
            expect(board).toHaveLength(6);
            return board.flatMap((category) => {
                expect(category.clues.map((clue) => clue.value)).toEqual([1, 2, 3, 4, 5].map((value) => value * (round + 1) * 100));
                return category.clues;
            });
        });
        expect(new Set(clues.map((clue) => clue.id)).size).toBe(60);
        expect(clues.every((clue) => clue.question && clue.answer)).toBe(true);
    });

    it('validates selection, reveal, once-only wrong and correct awards, close, and progression', () => {
        let state = ordinaryBoard();
        const first = state.boards[0][0]!.clues[0]!;
        expect(jeopardyAdmin(state, { type: 'select', clueId: 'bogus' })).toBe(state);
        state = jeopardyAdmin(state, { type: 'select', clueId: first.id });
        expect(jeopardyAdmin(state, { type: 'next-round' })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: true })).toBe(state);
        state = jeopardyAdmin(state, { type: 'reveal' });
        expect(jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: 'yes' })).toBe(state);
        state = jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: false });
        expect(state.teams[0]!.score).toBe(-100);
        expect(jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: false })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: true })).toBe(state);
        state = jeopardyAdmin(state, { type: 'award', teamId: 'blue', correct: true });
        expect(state.teams[1]!.score).toBe(100);
        state = jeopardyAdmin(state, { type: 'award', teamId: 'green', correct: false });
        expect(state.teams[2]!.score).toBe(-100);
        expect(jeopardyAdmin(state, { type: 'award', teamId: 'blue', correct: false })).toBe(state);
        state = jeopardyAdmin(state, { type: 'close' });
        expect(state.boards[0][0]!.clues[0]!.used).toBe(true);
        expect(jeopardyAdmin(state, { type: 'select', clueId: first.id })).toBe(state);
        state = jeopardyAdmin(state, { type: 'next-round' });
        expect(state.round).toBe(2);
        state = jeopardyAdmin(state, { type: 'next-round' });
        expect(state.round).toBe(3);
        expect(jeopardyAdmin(state, { type: 'next-round' })).toBe(state);
    });

    it('never broadcasts unrevealed answers, including a clue closed without revealing', () => {
        let state = ordinaryBoard();
        const clue = state.boards[0][0]!.clues[0]!;
        const other = state.boards[0][0]!.clues[1]!;
        expect(jeopardyPlayerState(state).boards.flatMap((board) => board.flatMap((category) => category.clues)).every((item) => item.answer === '')).toBe(true);
        expect(jeopardyPlayerState(state).final.answer).toBe('');
        state = jeopardyAdmin(state, { type: 'select', clueId: clue.id });
        expect(jeopardyPlayerState(state).boards[0][0]!.clues[0]!.answer).toBe('');
        state = jeopardyAdmin(state, { type: 'close' });
        expect(jeopardyPlayerState(state).boards[0][0]!.clues[0]!.answer).toBe('');
        state = jeopardyAdmin(state, { type: 'select', clueId: other.id });
        state = jeopardyAdmin(state, { type: 'reveal' });
        expect(jeopardyPlayerState(state).boards[0][0]!.clues[1]!.answer).toBe(other.answer);
        state = jeopardyAdmin(state, { type: 'close' });
        expect(jeopardyPlayerState(state).boards[0][0]!.clues[1]!.answer).toBe(other.answer);
    });

    it('accepts only bounded final submissions and requires host review for one settlement per team', () => {
        let state = ordinaryBoard();
        state = { ...state, teams: state.teams.map((team) => ({ ...team, score: team.id === 'red' ? 500 : 100 })) };
        state = jeopardyAdmin(state, { type: 'set-player-team', playerId: 'p1', teamId: 'red' });
        state = jeopardyAdmin(state, { type: 'set-player-team', playerId: 'p2', teamId: 'blue' });
        state = jeopardyAdmin(state, { type: 'set-player-team', playerId: 'p1b', teamId: 'red' });
        expect(jeopardyPlayerAction(state, 'p1', { type: 'award', teamId: 'red', correct: true })).toBe(state);
        state = jeopardyAdmin(jeopardyAdmin(state, { type: 'next-round' }), { type: 'next-round' });
        for (const action of [
            null, { type: 'award', teamId: 'red', correct: true },
            { type: 'final-submit', answer: '', wager: 1 }, { type: 'final-submit', answer: 'x'.repeat(201), wager: 1 },
            { type: 'final-submit', answer: 'x', wager: -1 }, { type: 'final-submit', answer: 'x', wager: 501 },
            { type: 'final-submit', answer: 'x', wager: 1.5 }, { type: 'final-submit', answer: 'x', wager: NaN }
        ]) expect(jeopardyPlayerAction(state, 'p1', action)).toBe(state);
        for (const wager of [-1, 501, 1.5, NaN, Infinity, '100']) {
            expect(jeopardyAdmin(state, { type: 'final-wager', teamId: 'red', wager })).toBe(state);
        }
        expect(jeopardyAdmin(state, { type: 'final-wager', teamId: 'invalid', wager: 0 })).toBe(state);
        expect(jeopardyPlayerAction(state, 'p1', { type: 'final-wager', teamId: 'red', wager: 200 })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'set-player-team', playerId: 'p1', teamId: 'blue' })).toBe(state);
        expect(jeopardyPlayerState(state).final.question).toBe('');
        expect(jeopardyAdmin(state, { type: 'final-question' })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'final-wager', teamId: 'blue', wager: 200 })).toBe(state);
        state = jeopardyAdmin(state, { type: 'final-wager', teamId: 'red', wager: 200 });
        expect(jeopardyPlayerState(state).final.wagers[0]!.wager).toBe(0);
        expect(jeopardyAdmin(state, { type: 'final-wager', teamId: 'red', wager: 100 })).toBe(state);
        state = jeopardyAdmin(state, { type: 'final-wager', teamId: 'blue', wager: 100 });
        state = jeopardyAdmin(state, { type: 'final-wager', teamId: 'green', wager: 0 });
        expect(jeopardyAdmin(state, { type: 'final-question' })).toBe(state);
        state = jeopardyAdmin(state, { type: 'final-wager', teamId: 'orange', wager: 0 });
        state = jeopardyAdmin(state, { type: 'final-question' });
        expect(jeopardyAdmin(state, { type: 'final-wager', teamId: 'red', wager: 0 })).toBe(state);
        expect(jeopardyPlayerAction(state, 'p1', { type: 'final-submit', answer: '' })).toBe(state);
        expect(jeopardyPlayerAction(state, 'p1', { type: 'final-submit', answer: 'x'.repeat(201) })).toBe(state);
        state = jeopardyPlayerAction(state, 'p1', { type: 'final-submit', answer: ' secret response ' });
        expect(state.teams[0]!.score).toBe(500);
        expect(jeopardyPlayerAction(state, 'p1', { type: 'final-submit', answer: 'again', wager: 1 })).toBe(state);
        expect(JSON.stringify(jeopardyPlayerState(state))).not.toContain('secret response');
        expect(jeopardyPlayerState(state).final.submissions).toEqual([]);
        expect(jeopardyPlayerAction(state, 'p1b', { type: 'final-submit', answer: 'other teammate' })).toBe(state);
        state = jeopardyPlayerAction(state, 'p2', { type: 'final-submit', answer: 'second' });
        state = jeopardyAdmin(state, { type: 'reveal' });
        expect(jeopardyPlayerState(state).final.submissions[0]!.answer).toBe('secret response');
        expect(jeopardyPlayerState(state).final.answer).toBe(state.final.answer);
        expect(jeopardyPlayerAction(state, 'p3', { type: 'final-submit', answer: 'late', wager: 0 })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'final-review', playerId: 'p1', teamId: 'blue', correct: true })).toBe(state);
        state = jeopardyAdmin(state, { type: 'override-team-score', teamId: 'red', score: 50 });
        state = jeopardyAdmin(state, { type: 'final-review', playerId: 'p1', teamId: 'red', correct: false });
        expect(state.teams[0]!.score).toBe(-150);
        expect(jeopardyAdmin(state, { type: 'final-review', playerId: 'p1', teamId: 'red', correct: false })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'final-review', playerId: 'p2', teamId: 'red', correct: true })).toBe(state);
        state = jeopardyAdmin(state, { type: 'final-review', playerId: 'p2', teamId: 'blue', correct: true });
        expect(state.teams[1]!.score).toBe(200);
        state = jeopardyAdmin(state, { type: 'final-complete' });
        expect(jeopardyAdmin(state, { type: 'final-review', playerId: 'p2', teamId: 'green', correct: true })).toBe(state);
    });

    it('renders host controls and a full-screen clue without leaking the answer to players', () => {
        const action = vi.fn();
        let state = ordinaryBoard();
        state = jeopardyAdmin(state, { type: 'set-player-team', playerId: 'p1', teamId: 'red' });
        const clue = state.boards[0][0]!.clues[0]!;
        const host = renderToStaticMarkup(<JeopardyBoard state={state} isHost onAction={action} />);
        expect(host).toContain('Next round');
        state = jeopardyAdmin(state, { type: 'select', clueId: clue.id });
        const player = renderToStaticMarkup(<JeopardyBoard state={jeopardyPlayerState(state)} isHost={false} onAction={action} playerId="p1" />);
        expect(player).toContain('role="dialog"');
        expect(player).toContain(clue.question);
        expect(player).not.toContain(clue.answer);
        expect(player).not.toContain('Close clue');
        expect(player).not.toContain('Question text');
        expect(player).not.toContain('Set score');
        const editable = renderToStaticMarkup(<JeopardyBoard state={state} isHost onAction={action} />);
        expect(editable).toContain('Edit this question and answer');
        expect(editable).toContain('Question text');
        expect(editable).toContain('Answer text');
        expect(editable).toContain('Override team scores');
        state = jeopardyAdmin(state, { type: 'reveal' });
        const revealed = renderToStaticMarkup(<JeopardyBoard state={state} isHost onAction={action} />);
        expect(revealed).toContain(clue.answer);
        expect(revealed).toContain('Close clue');
        expect(revealed).toContain('Correct');
        state = jeopardyAdmin(state, { type: 'close' });
        state = jeopardyAdmin(jeopardyAdmin(state, { type: 'next-round' }), { type: 'next-round' });
        for (const team of state.teams) state = jeopardyAdmin(state, { type: 'final-wager', teamId: team.id, wager: 0 });
        state = jeopardyAdmin(state, { type: 'final-question' });
        const finalPlayer = renderToStaticMarkup(<JeopardyBoard state={jeopardyPlayerState(state)} isHost={false} onAction={action} playerId="p1" />);
        expect(finalPlayer).toContain('Submit final answer');
        expect(finalPlayer).not.toContain(state.final.answer);
    });

    it('shows wager controls only to the host and requires all four locked wagers', () => {
        let state = jeopardyAdmin(ordinaryBoard(), { type: 'set-player-team', playerId: 'p1', teamId: 'red' });
        state = jeopardyAdmin(jeopardyAdmin(state, { type: 'next-round' }), { type: 'next-round' });
        const host = renderToStaticMarkup(<JeopardyBoard state={state} isHost onAction={vi.fn()} />);
        const player = renderToStaticMarkup(<JeopardyBoard state={jeopardyPlayerState(state)} isHost={false} onAction={vi.fn()} playerId="p1" />);
        expect(host.match(/Lock wager/g)).toHaveLength(4);
        expect(host).toMatch(/disabled=""[^>]*>Reveal final question/);
        expect(player).not.toContain('Lock wager');
        expect(player).toContain('Waiting for the host');
        for (const team of state.teams) state = jeopardyAdmin(state, { type: 'final-wager', teamId: team.id, wager: 0 });
        const ready = renderToStaticMarkup(<JeopardyBoard state={state} isHost onAction={vi.fn()} />);
        expect(ready).not.toMatch(/disabled=""[^>]*>Reveal final question/);
    });

    it('hides special positions and clue text and reserves special scoring until completion', () => {
        let state = createJeopardy();
        const id = state.christmasOffClueIds[0];
        expect(state.boards[0].some((category) => category.clues.some((clue) => clue.id === id))).toBe(true);
        const publicState = jeopardyPlayerState(state);
        expect(publicState.christmasOffClueIds).toEqual([]);
        expect(publicState.boards.every((board) => board.every((category) => category.clues.every((clue) => !clue.question && !clue.answer)))).toBe(true);
        state = jeopardyAdmin(state, { type: 'select', clueId: id });
        expect(state.christmasOff?.phase).toBe('announcement');
        expect(jeopardyAdmin(state, { type: 'reveal' })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'close' })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: true })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'christmas-off-configure', value: { ...state.christmasOff, phase: 'playing', participantIds: [] } })).toBe(state);
        const participants = state.teams.flatMap((team) => [`${team.id}1`, `${team.id}2`]);
        for (const team of state.teams) {
            for (const playerId of [`${team.id}1`, `${team.id}2`]) state = jeopardyAdmin(state, { type: 'set-player-team', playerId, teamId: team.id });
        }
        state = jeopardyAdmin(state, { type: 'christmas-off-configure', value: {
            ...state.christmasOff, phase: 'playing', chooserId: participants[0], participantIds: participants, gameId: 'ice-bump'
        } });
        expect(jeopardyAdmin(state, { type: 'christmas-off-complete', winnerId: 'missing' })).toBe(state);
        state = jeopardyAdmin(state, { type: 'christmas-off-complete', winnerId: 'red1' });
        expect(state.christmasOff?.phase).toBe('complete');
        expect(state.teams[0]!.score).toBe(100);
        expect(jeopardyAdmin(state, { type: 'christmas-off-complete', winnerId: 'red1' })).toBe(state);
        const value = state.boards[0].flatMap((category) => category.clues).find((clue) => clue.id === id)!.value;
        const publicClue = jeopardyPlayerState(state).boards[0].flatMap((category) => category.clues).find((clue) => clue.id === id)!;
        expect(publicClue.question).toBeTruthy();
        expect(publicClue.answer).toBe('');
        expect(jeopardyAdmin(state, { type: 'award', teamId: 'blue', correct: true })).toBe(state);
        state = jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: true });
        expect(state.teams[0]!.score).toBe(100 + value * 2);
        const html = renderToStaticMarkup(<JeopardyBoard state={state} isHost onAction={vi.fn()} />);
        expect(html).toContain('first answer for double value');
        state = jeopardyAdmin(state, { type: 'close' });
        expect(state.christmasOff).toBeNull();
        expect(state.boards[0].flatMap((category) => category.clues).find((clue) => clue.id === id)!.used).toBe(true);
    });

    it('does not penalize wrong Christmas off answers and lets other teams answer after the winner', () => {
        let state = createJeopardy();
        const id = state.christmasOffClueIds[0]!;
        for (const team of state.teams) {
            for (const playerId of [`${team.id}1`, `${team.id}2`]) state = jeopardyAdmin(state, { type: 'set-player-team', playerId, teamId: team.id });
        }
        const participants = state.teams.flatMap((team) => [`${team.id}1`, `${team.id}2`]);
        state = jeopardyAdmin(state, { type: 'select', clueId: id });
        state = jeopardyAdmin(state, { type: 'christmas-off-configure', value: {
            ...state.christmasOff, phase: 'playing', chooserId: participants[0], participantIds: participants, gameId: 'ice-bump'
        } });
        state = jeopardyAdmin(state, { type: 'christmas-off-complete', winnerId: 'red1' });
        state = jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: false });
        expect(state.teams[0]!.score).toBe(100);
        const hiddenClue = jeopardyPlayerState(state).boards[0].flatMap((category) => category.clues).find((clue) => clue.id === id)!;
        expect(hiddenClue.answer).toBe('');
        const host = renderToStaticMarkup(<JeopardyBoard state={state} isHost onAction={vi.fn()} />);
        expect(host).toContain('Host-only answer:');
        expect(host).toContain('>Correct</button>');
        const guest = renderToStaticMarkup(<JeopardyBoard state={jeopardyPlayerState(state)} isHost={false} onAction={vi.fn()} />);
        expect(guest).not.toContain('Host-only answer:');
        state = jeopardyAdmin(state, { type: 'award', teamId: 'blue', correct: false });
        expect(state.teams[1]!.score).toBe(0);
        const value = state.boards[0].flatMap((category) => category.clues).find((clue) => clue.id === id)!.value;
        state = jeopardyAdmin(state, { type: 'award', teamId: 'green', correct: true });
        expect(state.teams[2]!.score).toBe(value);
        expect(jeopardyPlayerState(state).boards[0].flatMap((category) => category.clues).find((clue) => clue.id === id)!.answer).toBe('');
        state = jeopardyAdmin(state, { type: 'reveal' });
        expect(jeopardyPlayerState(state).boards[0].flatMap((category) => category.clues).find((clue) => clue.id === id)!.answer).toBeTruthy();
        expect(jeopardyAdmin(state, { type: 'award', teamId: 'orange', correct: false })).toBe(state);
    });

    it('imports an unplayed category without changing clue identities or revealing answers', () => {
        let state = ordinaryBoard();
        const text = 'Winter\nOne | A\nTwo | B\nThree | C\nFour | D\nFive | E';
        const previous = state.boards[1][2]!;
        state = jeopardyAdmin(state, { type: 'import-category', round: 2, category: 2, text });
        const imported = state.boards[1][2]!;
        expect(imported.name).toBe('Winter');
        expect(imported.clues.map((clue) => clue.id)).toEqual(previous.clues.map((clue) => clue.id));
        expect(imported.clues.map((clue) => clue.value)).toEqual(previous.clues.map((clue) => clue.value));
        expect(imported.clues.map((clue) => clue.answer)).toEqual(['A', 'B', 'C', 'D', 'E']);
        expect(jeopardyPlayerState(state).boards[1][2]!.clues.every((clue) => !clue.answer && !clue.question)).toBe(true);
        expect(() => jeopardyAdmin(state, { type: 'import-category', round: 2, category: 2, text: 'incomplete' })).toThrow();
        expect(state.boards[1][2]).toBe(imported);
        state = jeopardyAdmin(state, { type: 'next-round' });
        state = jeopardyAdmin(state, { type: 'select', clueId: imported.clues[0]!.id });
        expect(() => jeopardyAdmin(state, { type: 'import-category', round: 2, category: 2, text })).toThrow('unplayed');
        state = jeopardyAdmin(state, { type: 'close' });
        expect(() => jeopardyAdmin(state, { type: 'import-category', round: 2, category: 2, text })).toThrow('unplayed');
    });

    it('marks the Christmas off for the host, never for a player', () => {
        const state = createJeopardy();
        const clue = state.boards[0].flatMap((category) => category.clues).find((item) => item.id === state.christmasOffClueIds[0])!;
        const host = renderToStaticMarkup(<JeopardyBoard state={state} isHost onAction={vi.fn()} />);
        const player = renderToStaticMarkup(<JeopardyBoard state={jeopardyPlayerState(state)} isHost={false} onAction={vi.fn()} />);
        expect(host).toContain(`${clue.value} ★`);
        expect(host.match(/ ★/g)).toHaveLength(4);
        expect(player).not.toContain('★');
        expect(jeopardyPlayerState(state).christmasOffClueIds).toEqual([]);
    });

    it('cancels a Christmas off without scoring or getting stuck on the clue', () => {
        let state = createJeopardy();
        const scores = state.teams;
        const id = state.christmasOffClueIds[0];
        state = jeopardyAdmin(state, { type: 'select', clueId: id });
        state = jeopardyAdmin(state, { type: 'christmas-off-cancel' });
        expect(state.teams).toBe(scores);
        expect(state.selectedClueId).toBeNull();
        expect(state.christmasOff).toBeNull();
        expect(state.boards[0].flatMap((category) => category.clues).find((clue) => clue.id === id)!.used).toBe(true);
    });
});
