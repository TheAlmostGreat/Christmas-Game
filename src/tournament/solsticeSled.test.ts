import { afterEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { solsticeSled, sledArenaPositions, sledState, SLED_FINISH, SLED_MAX_TURNS, SLED_TURN_MS } from './solsticeSled';
import type { Round } from './types';

afterEach(() => { vi.useRealTimers(); });

function lock(round: Round, id: string, lane: number, stunt = false): Round {
    return solsticeSled.play(round, id, { turn: sledState(round).turn, lane, stunt })!.round;
}

describe('Solstice Sled', () => {
    it('shows every racer in a 3D arena when all twelve share a position', () => {
        const ids = Array.from({ length: 12 }, (_, i) => `sled-${i}`);
        const initial = solsticeSled.createRound(ids), data = sledState(initial);
        const round: Round = { ...initial, data: { ...data, racers: Object.fromEntries(ids.map((id) =>
            [id, { ...data.racers[id]!, lane: 1, distance: 0 }])) } };
        const markup = renderToStaticMarkup(createElement(solsticeSled.PlayerView, { round, playerId: ids[0]!, send: vi.fn() }));
        expect(markup).toContain('Solstice Sled course');
        expect(markup).toMatch(/<div class="party-arena"[^>]*role="application"[^>]*><\/div>/);
        for (let i = 1; i <= 12; i++) expect(markup).toContain(`Sled ${i}`);
        const positions = sledArenaPositions(sledState(round), ids[0]!, 1, true);
        for (const [i, position] of positions.entries()) for (const other of positions.slice(i + 1)) {
            expect(Math.hypot(position.x - other.x, position.z - other.z)).toBeGreaterThanOrEqual(.9);
        }
    });

    it('requires 2–12 distinct racers and does not add late joiners', () => {
        expect(() => solsticeSled.createRound(['a'])).toThrow('2 to 12');
        expect(() => solsticeSled.createRound(['a', 'a'])).toThrow('2 to 12');
        expect(() => solsticeSled.createRound(Array.from({ length: 13 }, (_, i) => `${i}`))).toThrow('2 to 12');
        const round = solsticeSled.createRound(Array.from({ length: 12 }, (_, i) => `${i}`));
        expect(solsticeSled.addPlayer(round, 'late')).toBe(round);
    });

    it('shows a locked lane choice while waiting for the other racers', () => {
        const round = lock(solsticeSled.createRound(['a', 'b']), 'a', 1);
        const positions = sledArenaPositions(sledState(round), 'a', 0, false);
        expect(positions.find((actor) => actor.id === 'a')!.x).toBeGreaterThan(-1.5);
    });

    it('validates identity, turn, lane, stunt, duplicate, and deadline on the host', () => {
        vi.useFakeTimers(); vi.setSystemTime(1000);
        const round = solsticeSled.createRound(['a', 'b']);
        for (const [id, action] of [
            ['intruder', { turn: 0, lane: 0, stunt: false }], ['a', { turn: 1, lane: 0, stunt: false }],
            ['a', { turn: 0, lane: 2, stunt: false }], ['a', { turn: 0, lane: NaN, stunt: false }],
            ['a', { turn: 0, lane: 0, stunt: 1 }], ['a', null]
        ] as const) expect(solsticeSled.play(round, id, action)).toBeNull();
        const chosen = lock(round, 'a', 1);
        expect(solsticeSled.play(chosen, 'a', { turn: 0, lane: 0, stunt: false })).toBeNull();
        expect(solsticeSled.tick!(chosen, 1000)).toBeNull();
        vi.setSystemTime(1000 + SLED_TURN_MS);
        expect(solsticeSled.play(chosen, 'b', { turn: 0, lane: 1, stunt: false })).toBeNull();
        const next = sledState(solsticeSled.tick!(chosen, Date.now())!.round);
        expect(next.turn).toBe(1);
        expect(next.racers['b']!.distance).toBe(6);
        expect(next.racers['b']!.note).toContain('Coasted');
    });

    it('applies ramp stunts, missed stunts, and simultaneous bumps', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        const initial = solsticeSled.createRound(['a', 'b', 'c', 'd']);
        const data = sledState(initial);
        let round: Round = { ...initial, data: { ...data, racers: {
            a: { lane: 0, distance: 10, finish: null, note: '' },
            b: { lane: 0, distance: 10, finish: null, note: '' },
            c: { lane: 1, distance: 10, finish: null, note: '' },
            d: { lane: 2, distance: 10, finish: null, note: '' }
        } } };
        round = lock(round, 'a', 0, true); round = lock(round, 'b', 0, true);
        round = lock(round, 'c', 1, true); round = lock(round, 'd', 2);
        const next = sledState(solsticeSled.tick!(round, 1)!.round);
        expect(next.racers['a']!.distance).toBe(22);
        expect(next.racers['b']!.distance).toBe(22);
        expect(next.racers['a']!.note).toContain('Bumped');
        expect(next.racers['c']!.distance).toBe(17);
        expect(next.racers['c']!.note).toContain('Missed ramp');
        expect(next.racers['d']!.distance).toBe(20);
    });

    it('ranks finish times and ties, and awards exactly once', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        const initial = solsticeSled.createRound(['a', 'b', 'c']);
        const data = sledState(initial);
        let round: Round = { ...initial, data: { ...data, racers: {
            a: { lane: 0, distance: 95, finish: null, note: '' },
            b: { lane: 1, distance: 95, finish: null, note: '' },
            c: { lane: 2, distance: 91, finish: null, note: '' }
        } } };
        round = lock(round, 'a', 0); round = lock(round, 'b', 1); round = lock(round, 'c', 2);
        const result = solsticeSled.tick!(round, 1)!;
        expect(sledState(result.round).finished).toBe(true);
        expect(result.awards).toEqual({ a: 5, b: 5, c: 2 });
        expect(result.placements).toEqual([[['a'], ['b']], [['c']]]);
        expect(solsticeSled.tick!(result.round, 100000)).toBeNull();
        expect(solsticeSled.play(result.round, 'a', { turn: 1, lane: 0, stunt: false })).toBeNull();
    });

    it('runs local computer choices and finishes with absent players by the leg limit', () => {
        vi.useFakeTimers(); vi.setSystemTime(0);
        const ids = ['you', 'bot1', 'bot2', 'bot3', 'bot4', 'bot5'];
        let round = solsticeSled.createPreviewRound!(ids);
        let awards: Record<string, number> | undefined;
        for (let turn = 0; turn < SLED_MAX_TURNS && !sledState(round).finished; turn++) {
            for (const id of ids.slice(1)) {
                const action = solsticeSled.previewBotAction!(round, id);
                if (action) round = solsticeSled.play(round, id, action)!.round;
                expect(solsticeSled.previewBotAction!(round, id)).toBeNull();
            }
            vi.advanceTimersByTime(SLED_TURN_MS);
            const result = solsticeSled.tick!(round, Date.now())!;
            round = result.round; awards = result.awards;
        }
        expect(sledState(round).finished).toBe(true);
        expect(sledState(round).racers['bot1']!.distance).toBe(SLED_FINISH);
        expect(Object.keys(awards!)).toHaveLength(ids.length);
        expect(solsticeSled.tick!(round, Date.now() + SLED_TURN_MS)).toBeNull();
    });
});
