import { describe, expect, it } from 'vitest';
import { lanternLookout } from './lanternLookout';
import { presentRelay } from './presentRelay';
import { snowflakeSteps } from './snowflakeSteps';
import { playPreview, startPreview } from './preview';

const players = ['one', 'two', 'three', 'four'];

describe('Christmas party games', () => {
    it('scores each snowflake step once and allows late players', () => {
        let round = snowflakeSteps.createRound(['one']);
        round = snowflakeSteps.addPlayer(round, 'two');
        const data = round.data as { pattern: string[] };
        expect(snowflakeSteps.play(round, 'two', { step: 1, color: 'candy' })).toBeNull();
        const first = snowflakeSteps.play(round, 'two', { step: 0, color: data.pattern[0] })!;
        expect(first.points).toBe(1);
        expect(snowflakeSteps.play(first.round, 'two', { step: 0, color: data.pattern[0] })).toBeNull();
        let result = first;
        for (let step = 1; step < 5; step++) result = snowflakeSteps.play(result.round, 'two', { step, color: data.pattern[step] })!;
        expect(snowflakeSteps.play(result.round, 'two', { step: 5, color: 'candy' })).toBeNull();
    });

    it('requires four players, alternates relay turns, and awards both winning teammates exactly once', () => {
        expect(() => presentRelay.createRound(players.slice(0, 3))).toThrow('exactly four');
        expect(() => presentRelay.createRound(['one', 'one', 'two', 'three'])).toThrow('exactly four');
        let round = presentRelay.createRound(players);
        const initial = round.data as { teams: { players: string[] }[]; orders: string[] };
        expect(presentRelay.play(round, initial.teams[0]!.players[1]!, { turn: 0, color: initial.orders[0] })).toBeNull();
        let awards: Record<string, number> | undefined;
        for (let team = 0; team < 2; team++) {
            for (let turn = 0; turn < 6; turn++) {
                const color = team === 0 ? initial.orders[turn] : initial.orders[turn] === 'candy' ? 'pine' : 'candy';
                const result = presentRelay.play(round, initial.teams[team]!.players[turn % 2]!, { turn, color })!;
                round = result.round;
                awards = result.awards;
            }
        }
        expect(awards).toEqual(Object.fromEntries(initial.teams.flatMap((team, index) => team.players.map((id) => [id, index === 0 ? 5 : 0]))));
        expect(presentRelay.play(round, initial.teams[0]!.players[0]!, { turn: 6, color: 'candy' })).toBeNull();
    });

    it('awards both relay teams in a tie', () => {
        let round = presentRelay.createRound(players);
        const data = round.data as { teams: { players: string[] }[]; orders: string[] };
        let awards: Record<string, number> | undefined;
        for (const team of data.teams) {
            for (let turn = 0; turn < 6; turn++) {
                const result = presentRelay.play(round, team.players[turn % 2]!, { turn, color: data.orders[turn] })!;
                round = result.round;
                awards = result.awards;
            }
        }
        expect(awards).toEqual(Object.fromEntries(players.map((id) => [id, 2])));
    });

    it('resolves lookout choices and awards the correct side', () => {
        expect(() => lanternLookout.createRound(players.slice(0, 3))).toThrow('exactly four');
        let round = lanternLookout.createRound(players);
        const data = round.data as { keeper: string; travelers: string[] };
        expect(lanternLookout.play(round, data.travelers[0]!, { round: 1, color: 'candy' })).toBeNull();
        round = lanternLookout.play(round, data.keeper, { round: 1, color: 'candy' })!.round;
        const first = lanternLookout.play(round, data.travelers[0]!, { round: 1, color: 'candy' })!;
        expect(lanternLookout.play(first.round, data.travelers[0]!, { round: 1, color: 'pine' })).toBeNull();
        round = lanternLookout.play(first.round, data.travelers[1]!, { round: 1, color: 'candy' })!.round;
        const final = lanternLookout.play(round, data.travelers[2]!, { round: 1, color: 'candy' })!;
        expect(final.awards).toEqual({ [data.keeper]: 5 });
        expect(lanternLookout.play(final.round, data.keeper, { round: 2, color: 'pine' })).toBeNull();
    });

    it('awards the whole traveler team when anyone survives four rounds', () => {
        let round = lanternLookout.createRound(players);
        const data = round.data as { keeper: string; travelers: string[] };
        let awards: Record<string, number> | undefined;
        for (let turn = 1; turn <= 4; turn++) {
            round = lanternLookout.play(round, data.keeper, { round: turn, color: 'candy' })!.round;
            for (const id of data.travelers) {
                const result = lanternLookout.play(round, id, { round: turn, color: 'pine' })!;
                round = result.round;
                awards = result.awards;
            }
        }
        expect(awards).toEqual(Object.fromEntries(data.travelers.map((id) => [id, 5])));
    });

    it.each(['present-relay', 'lantern-lookout'])('completes %s in local preview with computer players', (gameId) => {
        let preview = startPreview(gameId);
        for (let iteration = 0; iteration < 20; iteration++) {
            const data = preview.round!.data as { finished: boolean; round?: number; teams?: { players: string[]; turn: number }[] };
            if (data.finished) break;
            const turn = data.teams?.find((team) => team.players.includes('local-preview-player'))?.turn;
            const action = gameId === 'present-relay' ? { turn, color: 'candy' } : { round: data.round, color: 'candy' };
            const next = playPreview(preview, action);
            expect(next).not.toBe(preview);
            preview = next;
        }
        expect(preview.round!.data).toHaveProperty('finished', true);
    });
});
