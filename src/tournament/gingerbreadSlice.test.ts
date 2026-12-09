import { describe, expect, it } from 'vitest';
import { gingerbreadSlice, sliceError } from './gingerbreadSlice';
import { playPreview, PREVIEW_PLAYER_ID, startPreview } from './preview';

interface Team { players: string[]; cuts: number[] }
interface SliceTestState { teams: Team[]; finished: boolean }

describe('Gingerbread Slice', () => {
    it('measures the area on each side of a cut', () => {
        const rectangle = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
        expect(sliceError(rectangle, 50, 50)).toBe(0);
        expect(sliceError(rectangle, 25, 25)).toBe(50);
        expect(sliceError(rectangle, 0, 100)).toBe(0);
    });

    it('balances teams, validates turns and awards both teams in a tie', () => {
        expect(() => gingerbreadSlice.createRound(['one'])).toThrow('2 to 12');
        let round = gingerbreadSlice.createRound(['one', 'two', 'three', 'four', 'five']);
        const data = round.data as SliceTestState;
        expect(data.teams.map((team) => team.players.length)).toEqual([3, 2]);
        expect(gingerbreadSlice.play(round, data.teams[0]!.players[1]!, { step: 0, position: 50 })).toBeNull();
        let awards: Record<string, number> | undefined;
        for (const team of data.teams) for (let step = 0; step < 6; step++) {
            const result = gingerbreadSlice.play(round, team.players[step % team.players.length]!, { step, position: 50 })!;
            round = result.round;
            awards = result.awards;
        }
        expect(awards).toEqual(Object.fromEntries(data.teams.flatMap((team) => team.players.map((id) => [id, 2]))));
        expect(gingerbreadSlice.play(round, data.teams[0]!.players[0]!, { step: 6, position: 50 })).toBeNull();
    });

    it('completes a local game with bots', () => {
        let preview = startPreview('gingerbread-slice');
        for (let i = 0; i < 6 && !(preview.round!.data as SliceTestState).finished; i++) {
            const team = (preview.round!.data as SliceTestState).teams.find((item) => item.players.includes(PREVIEW_PLAYER_ID))!;
            preview = playPreview(preview, { step: team.cuts.length, position: 50 });
        }
        expect((preview.round!.data as SliceTestState).finished).toBe(true);
    });
});
