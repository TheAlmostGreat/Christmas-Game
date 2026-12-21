import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { createJeopardy, jeopardyAdmin, jeopardyPlayerAction, jeopardyPlayerState, JeopardyBoard } from './jeopardy';

function ordinaryBoard(): ReturnType<typeof createJeopardy> {
    return { ...createJeopardy(), christmasOffClueIds: ['', ''] };
}

describe('Christmas Jeopardy', () => {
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
            expect(jeopardyPlayerAction(state, 'p1', { type: 'final-wager', wager })).toBe(state);
        }
        expect(jeopardyPlayerAction(state, 'outsider', { type: 'final-wager', wager: 0 })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'set-player-team', playerId: 'p1', teamId: 'blue' })).toBe(state);
        expect(jeopardyPlayerState(state).final.question).toBe('');
        expect(jeopardyPlayerAction(state, 'p2', { type: 'final-wager', wager: 200 })).toBe(state);
        state = jeopardyPlayerAction(state, 'p1', { type: 'final-wager', wager: 200 });
        expect(jeopardyPlayerState(state).final.wagers[0]!.wager).toBe(0);
        expect(jeopardyPlayerAction(state, 'p1b', { type: 'final-wager', wager: 100 })).toBe(state);
        state = jeopardyPlayerAction(state, 'p2', { type: 'final-wager', wager: 100 });
        state = jeopardyAdmin(state, { type: 'final-question' });
        expect(jeopardyPlayerAction(state, 'p2', { type: 'final-wager', wager: 0 })).toBe(state);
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
        state = jeopardyAdmin(state, { type: 'final-review', playerId: 'p1', teamId: 'red', correct: false });
        expect(state.teams[0]!.score).toBe(300);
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
        state = jeopardyAdmin(state, { type: 'reveal' });
        const revealed = renderToStaticMarkup(<JeopardyBoard state={state} isHost onAction={action} />);
        expect(revealed).toContain(clue.answer);
        expect(revealed).toContain('Close clue');
        expect(revealed).toContain('Correct');
        state = jeopardyAdmin(state, { type: 'close' });
        state = jeopardyAdmin(jeopardyAdmin(state, { type: 'next-round' }), { type: 'next-round' });
        state = jeopardyPlayerAction(state, 'p1', { type: 'final-wager', wager: 0 });
        state = jeopardyAdmin(state, { type: 'final-question' });
        const finalPlayer = renderToStaticMarkup(<JeopardyBoard state={jeopardyPlayerState(state)} isHost={false} onAction={action} playerId="p1" />);
        expect(finalPlayer).toContain('Submit final answer');
        expect(finalPlayer).not.toContain(state.final.answer);
    });

    it('hides special positions and clue text and reserves special scoring until completion', () => {
        let state = createJeopardy();
        const id = state.christmasOffClueIds[0];
        expect(state.boards[0].some((category) => category.clues.some((clue) => clue.id === id))).toBe(true);
        const publicState = jeopardyPlayerState(state);
        expect(publicState.christmasOffClueIds).toEqual(['', '']);
        expect(publicState.boards.every((board) => board.every((category) => category.clues.every((clue) => !clue.question && !clue.answer)))).toBe(true);
        state = jeopardyAdmin(state, { type: 'select', clueId: id });
        expect(state.christmasOff?.phase).toBe('announcement');
        expect(jeopardyAdmin(state, { type: 'reveal' })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'close' })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: true })).toBe(state);
        expect(jeopardyAdmin(state, { type: 'christmas-off-configure', value: { ...state.christmasOff, phase: 'playing', participantIds: [] } })).toBe(state);
        state = jeopardyAdmin(state, { type: 'christmas-off-configure', value: {
            ...state.christmasOff, phase: 'playing', chooserId: 'p1', participantIds: ['p1'], gameId: 'ice-bump'
        } });
        state = jeopardyAdmin(state, { type: 'christmas-off-complete' });
        expect(state.christmasOff?.phase).toBe('complete');
        const value = state.boards[0].flatMap((category) => category.clues).find((clue) => clue.id === id)!.value;
        state = jeopardyAdmin(state, { type: 'award', teamId: 'red', correct: true });
        expect(state.teams[0]!.score).toBe(value);
        const html = renderToStaticMarkup(<JeopardyBoard state={state} isHost onAction={vi.fn()} />);
        expect(html).toContain('Christmas off complete');
        state = jeopardyAdmin(state, { type: 'close' });
        expect(state.christmasOff).toBeNull();
        expect(state.boards[0].flatMap((category) => category.clues).find((clue) => clue.id === id)!.used).toBe(true);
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
        expect(player).not.toContain('★');
        expect(jeopardyPlayerState(state).christmasOffClueIds).toEqual(['', '']);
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
