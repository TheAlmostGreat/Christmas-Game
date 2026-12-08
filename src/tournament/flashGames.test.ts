import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { hexHops } from './hexHops';
import { iceBump } from './iceBump';
import { sleighSort } from './sleighSort';
import type { GamePlugin, Round } from './types';

const order = ['a', 'b', 'c', 'd'];
function iceRound(): Round {
    return { id: 'ice', gameId: 'ice-bump', data: {
        order, current: 0, turn: 0, finished: false, winners: [],
        players: {
            a: { x: 50, y: 50, alive: true }, b: { x: 60, y: 50, alive: true },
            c: { x: 50, y: 20, alive: true }, d: { x: 20, y: 50, alive: true }
        }
    } };
}
function hopRound(): Round {
    return { id: 'hex', gameId: 'hex-hops', data: {
        order, current: 0, turn: 0, finished: false, winners: [], fallen: [],
        players: { a: { position: 12, alive: true }, b: { position: 7, alive: true }, c: { position: 4, alive: true }, d: { position: 24, alive: true } }
    } };
}

describe('Ice Bump', () => {
    it('knocks opponents out permanently and skips their turns', () => {
        const round = iceRound();
        const result = iceBump.play(round, 'a', { turn: 0, direction: 2, power: 3 })!;
        expect(result.points).toBe(0);
        expect(result.awards).toBeUndefined();
        expect(result.round.data).toMatchObject({ turn: 1, current: 2, players: { b: { alive: false } } });
        expect(round.data).toMatchObject({ players: { b: { alive: true } } });
        expect(iceBump.play(result.round, 'b', { turn: 1, direction: 0, power: 1 })).toBeNull();
        expect(iceBump.play(result.round, 'a', { turn: 1, direction: 0, power: 1 })).toBeNull();
        expect(iceBump.play(result.round, 'c', { turn: 0, direction: 0, power: 1 })).toBeNull();
        expect(iceBump.play(result.round, 'c', { turn: 1, direction: 8, power: 1 })).toBeNull();
        expect(iceBump.play(result.round, 'c', { turn: 1, direction: 0, power: 1.5 })).toBeNull();
        expect(iceBump.play(result.round, 'c', { turn: 1, direction: 4, power: 1 })).not.toBeNull();
        expect(iceBump.addPlayer(result.round, 'late')).toBe(result.round);
    });
    it('eliminates penguins left beyond melting ice', () => {
        const round = iceRound();
        const setup: Round = { ...round, data: { ...(round.data as object), turn: 3, players: {
            a: { x: 50, y: 50, alive: true }, b: { x: 91, y: 50, alive: true },
            c: { x: 50, y: 20, alive: true }, d: { x: 20, y: 50, alive: true }
        } } };
        const result = iceBump.play(setup, 'a', { turn: 3, direction: 4, power: 1 })!;
        expect(result.round.data).toMatchObject({ turn: 4, players: { b: { alive: false } } });
    });
    it('awards the survivor exactly once, including when the final move is a knockout', () => {
        const round = iceRound();
        const setup: Round = { ...round, data: { ...(round.data as object), players: {
            a: { x: 50, y: 50, alive: true }, b: { x: 60, y: 50, alive: true },
            c: { x: 50, y: 20, alive: false }, d: { x: 20, y: 50, alive: false }
        } } };
        const result = iceBump.play(setup, 'a', { turn: 0, direction: 2, power: 3 })!;
        expect(result.round.data).toMatchObject({ finished: true, winners: ['a'], players: { b: { alive: false } } });
        expect(result.awards).toEqual({ a: 5, b: 1, c: 1, d: 1 });
        expect(iceBump.play(result.round, 'a', { turn: 1, direction: 2, power: 3 })).toBeNull();
    });
    it('handles a simultaneous final fall as a tie', () => {
        const round = iceRound();
        const setup: Round = { ...round, data: { ...(round.data as object), players: {
            a: { x: 80, y: 50, alive: true }, b: { x: 91, y: 50, alive: true },
            c: { x: 50, y: 20, alive: false }, d: { x: 20, y: 50, alive: false }
        } } };
        const result = iceBump.play(setup, 'a', { turn: 0, direction: 2, power: 3 })!;
        expect(result.round.data).toMatchObject({ finished: true, winners: ['a', 'b'] });
        expect(result.awards).toEqual({ a: 2, b: 2, c: 1, d: 1 });
    });
});

describe('Hex Hops', () => {
    it('uses a shared falling board, enforces turn order and rejects stale or invalid hops', () => {
        const round = hopRound();
        expect(hexHops.play(round, 'b', { turn: 0, tile: 6 })).toBeNull();
        expect(hexHops.play(round, 'a', { turn: 0, tile: 0 })).toBeNull();
        expect(hexHops.play(round, 'a', { turn: 0, tile: 7 })).toBeNull();
        const result = hexHops.play(round, 'a', { turn: 0, tile: 13 })!;
        expect(result.round.data).toMatchObject({ turn: 1, current: 1, fallen: [12], players: { a: { position: 13 } } });
        expect(round.data).toMatchObject({ fallen: [] });
        expect(hexHops.play(result.round, 'b', { turn: 1, tile: 12 })).toBeNull();
        expect(hexHops.play(result.round, 'b', { turn: 0, tile: 6 })).toBeNull();
        expect(hexHops.play(result.round, 'b', { turn: 1, tile: 6 })).not.toBeNull();
        expect(hexHops.addPlayer(result.round, 'late')).toBe(result.round);
    });
    it('automatically eliminates trapped players and advances to the next survivor', () => {
        const round = hopRound();
        const keep = [12, 13, 7, 4, 24, 9, 19, 23];
        const setup: Round = { ...round, data: { ...(round.data as object), fallen: Array.from({ length: 25 }, (_, i) => i).filter((i) => !keep.includes(i)) } };
        const result = hexHops.play(setup, 'a', { turn: 0, tile: 13 })!;
        expect(result.round.data).toMatchObject({ current: 2, players: { b: { alive: false }, c: { alive: true } } });
        expect((result.round.data as { fallen: number[] }).fallen).toContain(7);
        expect(result.awards).toBeUndefined();
    });
    it('awards the last survivor once and supports simultaneous traps', () => {
        const round = hopRound();
        const fallen = Array.from({ length: 25 }, (_, i) => i).filter((i) => ![11, 12, 13].includes(i));
        const setup: Round = { ...round, data: { ...(round.data as object), fallen, players: {
            a: { position: 12, alive: true }, b: { position: 13, alive: true },
            c: { position: 4, alive: false }, d: { position: 24, alive: false }
        } } };
        const tie = hexHops.play(setup, 'a', { turn: 0, tile: 11 })!;
        expect(tie.round.data).toMatchObject({ finished: true, winners: ['a', 'b'] });
        expect(tie.awards).toEqual({ a: 2, b: 2, c: 1, d: 1 });
        expect(hexHops.play(tie.round, 'b', { turn: 1, tile: 14 })).toBeNull();
        const winSetup: Round = { ...setup, data: { ...(setup.data as object), fallen: fallen.filter((tile) => tile !== 10) } };
        const win = hexHops.play(winSetup, 'a', { turn: 0, tile: 11 })!;
        expect(win.round.data).toMatchObject({ finished: true, winners: ['a'] });
        expect(win.awards).toEqual({ a: 5, b: 1, c: 1, d: 1 });
    });
});

describe.each([iceBump, hexHops])('$name solo preview', (game: GamePlugin) => {
    it('tells late players to wait without changing the game', () => {
        const round = game.createRound(order);
        expect(game.addPlayer(round, 'late')).toBe(round);
        const html = renderToStaticMarkup(createElement(game.PlayerView, { round, playerId: 'late', send: () => undefined }));
        expect(html).toContain('play in the next game');
        expect(html).not.toContain('<button');
    });
    it('runs a four-player match with computer actions to completion', () => {
        expect(game.playerCount).toBe(4);
        const ids = ['local-preview-player', 'preview-bot-1', 'preview-bot-2', 'preview-bot-3'];
        let round = game.createRound(ids);
        let awards: Record<string, number> | undefined;
        for (let moves = 0; moves < 100; moves++) {
            const data = round.data as { order: string[]; current: number; finished: boolean };
            if (data.finished) break;
            const actor = data.order[data.current]!;
            const action = game.previewBotAction!(round, actor);
            expect(action).not.toBeNull();
            const result = game.play(round, actor, action)!;
            expect(result).not.toBeNull();
            round = result.round;
            if (result.awards) awards = result.awards;
        }
        expect(round.data).toMatchObject({ finished: true });
        expect(Object.keys(awards ?? {}).sort()).toEqual([...ids].sort());
    });
});

describe('Sleigh Sort', () => {
    it('rewards matching streaks, refills slots, and resets streaks on a miss', () => {
        const round = sleighSort.createRound(['a']);
        const setup: Round = { ...round, data: {
            initial: ['candy', 'pine', 'gold'], requests: ['candy', 'pine', 'ice'],
            refills: ['gold', 'ice', 'candy'], players: { a: { turn: 0, gifts: ['candy', 'pine', 'gold'], streak: 0, score: 0 } }
        } };
        const first = sleighSort.play(setup, 'a', { turn: 0, slot: 0 })!;
        expect(first.points).toBe(2);
        expect(sleighSort.play(first.round, 'a', { turn: 0, slot: 0 })).toBeNull();
        const second = sleighSort.play(first.round, 'a', { turn: 1, slot: 1 })!;
        expect(second.points).toBe(3);
        const third = sleighSort.play(second.round, 'a', { turn: 2, slot: 0 })!;
        expect(third.points).toBe(0);
        expect(third.round.data).toMatchObject({ players: { a: { turn: 3, streak: 0, score: 5 } } });
        expect(sleighSort.play(third.round, 'a', { turn: 3, slot: 1 })).toBeNull();
    });
    it('rejects malformed actions and allows late players the same starting challenge', () => {
        let round = sleighSort.createRound(['a']);
        expect(sleighSort.play(round, 'a', { turn: 0, slot: -1 })).toBeNull();
        expect(sleighSort.play(round, 'a', { turn: 0, slot: 1.5 })).toBeNull();
        expect(sleighSort.play(round, 'missing', { turn: 0, slot: 0 })).toBeNull();
        round = sleighSort.play(round, 'a', { turn: 0, slot: 0 })!.round;
        round = sleighSort.addPlayer(round, 'late');
        expect(sleighSort.addPlayer(round, 'late')).toBe(round);
        expect(sleighSort.play(round, 'late', { turn: 0, slot: 0 })).not.toBeNull();
    });
    it('finishes after eight deliveries in a solo round', () => {
        let round = sleighSort.createRound(['solo']);
        for (let turn = 0; turn < 8; turn++) round = sleighSort.play(round, 'solo', { turn, slot: 0 })!.round;
        expect(sleighSort.play(round, 'solo', { turn: 8, slot: 0 })).toBeNull();
    });
});
