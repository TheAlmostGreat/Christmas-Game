import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { ChristmasOffPanel, configureChristmasOff, createChristmasOff, pickChristmasOffClue, pickChristmasOffClues } from './christmasOff';
import { createJeopardy } from './jeopardy';
import type { GamePlugin, Player } from './types';

const players: Player[] = Array.from({ length: 10 }, (_, index) => ({
    id: `p${index}`, name: `Player ${index}`, connected: index !== 9, score: 0, avatarId: null
}));
const games = ['ice-bump', 'holiday-rooms', 'secret-santa', 'chameleon'].map((id) => ({ id, name: id } as GamePlugin));
const teams = createJeopardy().teams;
const playerTeams = Object.fromEntries(players.map((player, index) => [player.id, teams[Math.floor(index / 2) % 4]!.id]));
const initial = createChristmasOff('clue');
const configure = (chooser: string, others: string[], game = 'ice-bump') =>
    configureChristmasOff(initial, players, chooser, others, game, games, teams, playerTeams);

describe('Christmas off', () => {
    it('selects the requested number of distinct clues without replacement', () => {
        const clues = ['a', 'b', 'c', 'd'];
        expect(pickChristmasOffClues(clues, 4, () => 0)).toEqual(clues);
        expect(pickChristmasOffClues(clues, 2, () => 0.999)).toEqual(['d', 'c']);
        expect(pickChristmasOffClues(clues, 0)).toEqual([]);
        expect(clues).toEqual(['a', 'b', 'c', 'd']);
        for (const count of [-1, 5, 1.5, NaN, Infinity]) expect(() => pickChristmasOffClues(clues, count)).toThrow();
    });

    it('chooses every clue at the correct random boundaries and rejects invalid randomness', () => {
        const clues = ['a', 'b', 'c', 'd'];
        for (let index = 0; index < clues.length; index++) {
            expect(pickChristmasOffClue(clues, () => index / clues.length)).toBe(clues[index]);
            expect(pickChristmasOffClue(clues, () => (index + 0.999) / clues.length)).toBe(clues[index]);
        }
        expect(() => pickChristmasOffClue([], () => 0)).toThrow();
        for (const value of [-1, 1, NaN, Infinity]) expect(() => pickChristmasOffClue(clues, () => value)).toThrow();
    });

    it('requires two connected players from each team', () => {
        expect(initial).toEqual({ clueId: 'clue', chooserId: null, participantIds: [], gameId: null, phase: 'announcement' });
        const others = players.slice(1, 8).map((player) => player.id);
        const result = configure('p0', others);
        others.push('p8');
        expect(result.participantIds).toEqual(players.slice(0, 8).map((player) => player.id));
        expect(initial.phase).toBe('announcement');
        expect(() => configureChristmasOff(result, players, 'p0', [], 'ice-bump', games, teams, playerTeams)).toThrow();
    });

    it('rejects invalid rosters and games', () => {
        for (const [chooser, others] of [
            ['', []], ['missing', []], ['p9', []], ['p0', ['missing']], ['p0', ['p9']],
            ['p0', ['p0']], ['p0', ['p1', 'p1']], ['p0', players.slice(1, 9).map((player) => player.id)],
            ['p0', ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p8']]
        ] as [string, string[]][]) expect(() => configure(chooser, others)).toThrow();
        for (const game of ['', 'missing', 'holiday-rooms', 'secret-santa', 'chameleon']) {
            expect(() => configure('p0', players.slice(1, 8).map((player) => player.id), game)).toThrow();
        }
    });

    it('announces to everyone, restricts setup and completion controls to the host, and shows the chosen roster', () => {
        const props = { players, games, teams, playerTeams, onStart: vi.fn(), onComplete: vi.fn(), onCancel: vi.fn() };
        const host = renderToStaticMarkup(<ChristmasOffPanel {...props} state={initial} isHost />);
        expect(host).toContain('Christmas off!');
        expect(host).toContain('Question chooser');
        expect(host).toContain('ice-bump');
        expect(host).not.toContain('holiday-rooms');
        expect(host).not.toContain('Player 9');
        const guest = renderToStaticMarkup(<ChristmasOffPanel {...props} state={initial} isHost={false} />);
        expect(guest).toContain('Waiting for the host');
        expect(guest).not.toContain('Start Christmas off');
        expect(guest).not.toContain('Cancel Christmas off');
        expect(host).toContain('Cancel Christmas off without points');
        const started = configure('p0', players.slice(1, 8).map((player) => player.id));
        const playing = renderToStaticMarkup(<ChristmasOffPanel {...props} state={started} isHost={false} />);
        expect(playing).toContain('Player 0, Player 1');
        expect(playing).toContain('ice-bump');
        expect(playing).toContain('external meeting');
        expect(playing).not.toContain('Finish and return');
        expect(renderToStaticMarkup(<ChristmasOffPanel {...props} state={started} isHost />)).toContain('Finish and return');
        expect(renderToStaticMarkup(<ChristmasOffPanel {...props} state={{ ...started, phase: 'complete' }} isHost />)).toContain('Christmas off complete');
    });
});
