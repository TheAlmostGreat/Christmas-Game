import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { appendSecretSantaPoint, secretSanta } from './secretSanta';
import type { Round } from './types';

type Drawing = [number, number][][];
interface Card { id: string; artist: string; author: string; drawing: Drawing }
interface State {
    phase: string; players: string[]; words: Record<string, string>; cards: Card[];
    speakingOrder: string[]; deadline: number | null; guesses: Record<string, Record<string, string>>;
    scores: Record<string, number> | null;
}
interface View {
    phase: string; word: string | null; ownDrawing: Drawing | null; ownCard: string | null; drawings: { id: string; drawing: Drawing }[];
    results: { scores: Record<string, number>; cards: { artist: string; author: string; word: string; correct: number }[] } | null;
}
const ids = ['a', 'b', 'c'];
const state = (round: Round): State => round.data as State;
const view = (round: Round, id: string): View => secretSanta.playerRound!(round, id).data as View;
const play = (round: Round, id: string, action: unknown): Round => secretSanta.play(round, id, action)!.round;
function startDrawing(players = ids): Round {
    let round = secretSanta.createRound(players);
    for (const id of players) round = play(round, id, { type: 'word', word: `word ${id}` });
    return round;
}
function startGuessing(round = startDrawing()): Round {
    return secretSanta.tick!(round, state(round).deadline! + 2000)!.round;
}
function ballot(round: Round, voter: string, correct: (card: Card) => boolean): Record<string, string> {
    return Object.fromEntries(state(round).cards.filter((card) => card.artist !== voter).map((card) => [
        card.id, correct(card) ? card.artist : state(round).players.find((id) => id !== voter && id !== card.artist)!
    ]));
}

afterEach(() => { vi.useRealTimers(); });

describe('Secret Santa', () => {
    it('locks a 3–24 player roster and uses a random identity derangement even for duplicate words', () => {
        expect(secretSanta.manualOnly).toBe(true);
        for (const roster of [[], ['a', 'b'], [...ids, 'a'], Array.from({ length: 25 }, (_, i) => `${i}`)]) {
            expect(() => secretSanta.createRound(roster)).toThrow();
        }
        for (const size of [3, 4, 24]) {
            const roster = Array.from({ length: size }, (_, i) => `player${i}`);
            for (let attempt = 0; attempt < 8; attempt++) {
                let round = secretSanta.createRound(roster);
                expect(round.participantIds).toBeUndefined();
                expect(secretSanta.addPlayer(round, 'late')).toBe(round);
                for (const id of roster) round = play(round, id, { type: 'word', word: 'same' });
                const cards = state(round).cards;
                expect(new Set(cards.map((card) => card.author))).toEqual(new Set(roster));
                expect(new Set(cards.map((card) => card.artist))).toEqual(new Set(roster));
                expect(new Set(cards.map((card) => card.id)).size).toBe(size);
                expect(cards.every((card) => card.artist !== card.author)).toBe(true);
                expect(new Set(state(round).speakingOrder)).toEqual(new Set(roster));
            }
        }
    });

    it('redacts private prompts, assignments, ballots and drawing identities for players and spectators', () => {
        let round = secretSanta.createRound(ids);
        round = play(round, 'a', { type: 'word', word: 'very secret phrase' });
        for (const id of [...ids, 'spectator']) expect(JSON.stringify(view(round, id))).not.toContain('very secret phrase');
        round = play(round, 'b', { type: 'word', word: 'second phrase' });
        round = play(round, 'c', { type: 'word', word: 'third phrase' });
        const cards = state(round).cards;
        for (const id of ids) {
            const own = cards.find((card) => card.artist === id)!;
            const visible = view(round, id);
            expect(visible.word).toBe(state(round).words[own.author]);
            expect(visible.drawings).toEqual([]);
            expect(visible).not.toHaveProperty('cards');
        }
        expect(view(round, 'spectator').word).toBeNull();
        round = play(round, 'a', { type: 'drawing', drawing: [[[1, 2], [3, 4]]] });
        expect(view(round, 'a').ownDrawing).toEqual([[[1, 2], [3, 4]]]);
        expect(view(round, 'b').ownDrawing).toEqual([]);
        expect(view(round, 'spectator').ownDrawing).toBeNull();
        const ViewComponent = secretSanta.PlayerView;
        expect(renderToStaticMarkup(<ViewComponent round={secretSanta.playerRound!(round, 'a')} playerId="a" send={vi.fn()} />)).toContain('1,2 3,4');
        round = startGuessing(round);
        round = play(round, 'a', { type: 'guesses', guesses: ballot(round, 'a', () => true) });
        for (const id of [...ids, 'spectator']) {
            const visible = view(round, id);
            expect(visible.word).toBeNull();
            expect(visible.ownDrawing).toBeNull();
            expect(visible.results).toBeNull();
            expect(visible).not.toHaveProperty('guesses');
            expect(visible.drawings.map((card) => card.id)).toEqual(cards.map((card) => card.id));
            expect(visible.drawings.every((card) => Object.keys(card).sort().join(',') === 'drawing,id')).toBe(true);
            expect(JSON.stringify(visible)).not.toContain('very secret phrase');
        }
        expect(view(round, 'spectator').ownCard).toBeNull();
    });

    it('enforces the host deadline and rejects invalid words, drawings and guesses', () => {
        vi.useFakeTimers();
        vi.setSystemTime(1000);
        let round = secretSanta.createRound(ids);
        for (const action of [null, {}, { type: 'word', word: '' }, { type: 'word', word: 'a'.repeat(61) }, { type: 'word', word: 'two\nlines' }]) {
            expect(secretSanta.play(round, 'a', action)).toBeNull();
        }
        expect(secretSanta.play(round, 'late', { type: 'word', word: 'sneak' })).toBeNull();
        round = play(round, 'a', { type: 'word', word: '  snow man  ' });
        expect(secretSanta.play(round, 'a', { type: 'word', word: 'again' })).toBeNull();
        round = play(round, 'b', { type: 'word', word: 'b' });
        round = play(round, 'c', { type: 'word', word: 'c' });
        expect(state(round).deadline).toBe(91_000);
        expect(state(round).words['a']).toBe('snow man');
        for (const drawing of ['data:image/png;base64,abc', [[[1, 2, 3]]], [[[256, 1]]], [[[1.5, 2]]], [[[NaN, 1]]], [[]], Array.from({ length: 49 }, () => [[1, 2]]), [Array.from({ length: 193 }, () => [1, 2])]]) {
            expect(secretSanta.play(round, 'a', { type: 'drawing', drawing })).toBeNull();
        }
        expect(secretSanta.tick!(round, 90_999)).toBeNull();
        round = play(round, 'a', { type: 'drawing', drawing: [[[1, 2]]] });
        vi.setSystemTime(91_000);
        expect(secretSanta.tick!(round, 91_000)).toBeNull();
        round = play(round, 'a', { type: 'drawing', drawing: [[[1, 2], [3, 4]]] });
        vi.setSystemTime(93_000);
        expect(secretSanta.play(round, 'a', { type: 'drawing', drawing: [] })).toBeNull();
        round = secretSanta.tick!(round, 93_000)!.round;
        expect(view(round, 'a').drawings.find((card) => card.id === view(round, 'a').ownCard)?.drawing).toEqual([[[1, 2], [3, 4]]]);
        expect(secretSanta.tick!(round, 93_001)).toBeNull();
        const valid = ballot(round, 'a', () => false);
        const own = state(round).cards.find((card) => card.artist === 'a')!;
        const first = Object.keys(valid)[0]!;
        for (const guesses of [{}, { ...valid, [own.id]: 'b' }, { ...valid, [first]: 'a' }, { ...valid, [first]: 'outsider' }, []]) {
            expect(secretSanta.play(round, 'a', { type: 'guesses', guesses })).toBeNull();
        }
        round = play(round, 'a', { type: 'guesses', guesses: valid });
        expect(secretSanta.play(round, 'a', { type: 'guesses', guesses: valid })).toBeNull();
        expect(secretSanta.play(round, 'late', { type: 'guesses', guesses: valid })).toBeNull();
    });

    it('scores imperfect guesses and tied leading drawing authors, with a perfect ballot worth zero', () => {
        let round = startGuessing();
        const cards = state(round).cards;
        round = play(round, 'a', { type: 'guesses', guesses: ballot(round, 'a', () => true) });
        round = play(round, 'b', { type: 'guesses', guesses: ballot(round, 'b', (card) => card.artist === 'a') });
        const result = secretSanta.play(round, 'c', { type: 'guesses', guesses: ballot(round, 'c', () => false) })!;
        const scores: Record<string, number> = { a: 0, b: 1, c: 0 };
        for (const card of cards) scores[card.author]!++;
        expect(result.awards).toEqual(scores);
        expect(state(result.round).scores).toEqual(scores);
        expect(result.placements!.flat(2).sort()).toEqual([...ids].sort());
        expect(result.placements!.map((tie) => tie.map(([id]) => scores[id!]!))).toEqual(
            [...new Set(Object.values(scores))].sort((a, b) => b - a).map((score) => ids.filter((id) => scores[id] === score).map(() => score))
        );
        expect(secretSanta.play(result.round, 'c', { type: 'guesses', guesses: {} })).toBeNull();
        expect(secretSanta.tick!(result.round, Number.MAX_SAFE_INTEGER)).toBeNull();
        expect(view(result.round, 'spectator').results?.scores).toEqual(scores);
        const ViewComponent = secretSanta.PlayerView;
        const html = renderToStaticMarkup(<ViewComponent round={secretSanta.playerRound!(result.round, 'a')} playerId="a" send={vi.fn()} />);
        expect(html).toContain('Round scores');
        expect(html).toContain('Correct guesses:');
    });

    it('does not award an author bonus when no votes are correct', () => {
        let round = startGuessing();
        for (const id of ids.slice(0, -1)) round = play(round, id, { type: 'guesses', guesses: ballot(round, id, () => false) });
        const result = secretSanta.play(round, 'c', { type: 'guesses', guesses: ballot(round, 'c', () => false) })!;
        expect(result.awards).toEqual({ a: 0, b: 0, c: 0 });
        expect(result.placements).toEqual([[['a'], ['b'], ['c']]]);
    });

    it('keeps maximum-size redacted tournament broadcasts well below the relay limit', () => {
        const roster = Array.from({ length: 24 }, () => crypto.randomUUID());
        let round = secretSanta.createRound(roster);
        for (const id of roster) round = play(round, id, { type: 'word', word: '雪'.repeat(60) });
        const drawing = [Array.from({ length: 192 }, (_, i): [number, number] => [255 - i, 255 - i])];
        for (const id of roster) round = play(round, id, { type: 'drawing', drawing });
        round = startGuessing(round);
        const players = roster.map((id) => ({ id, name: '雪'.repeat(40), score: Number.MAX_SAFE_INTEGER, connected: true, avatarId: null }));
        const size = (current: Round): number => new TextEncoder().encode(JSON.stringify({
            type: 'state', tournament: { players, gameId: current.gameId, round: secretSanta.playerRound!(current, roster[0]!) }, hostTime: Date.now()
        })).length;
        expect(size(round)).toBeLessThan(100_000);
        for (const id of roster) round = play(round, id, { type: 'guesses', guesses: ballot(round, id, () => true) });
        expect(size(round)).toBeLessThan(100_000);
    });

    it('samples movements and keeps accepting points after reaching its bounded capacity', () => {
        let drawing: Drawing = appendSecretSantaPoint([], [0, 0], true);
        expect(appendSecretSantaPoint(drawing, [1, 1], false)).toBe(drawing);
        for (let i = 1; i < 3000; i++) drawing = appendSecretSantaPoint(drawing, [(i * 13) % 256, (i * 31) % 256], false);
        expect(drawing[0]!.length).toBeLessThanOrEqual(192);
        expect(drawing[0]!.at(-1)).toEqual([(2999 * 13) % 256, (2999 * 31) % 256]);
    });
});
