import { describe, expect, it } from 'vitest';
import { garlandGauntlet } from './garlandGauntlet';
import { playPreview, PREVIEW_PLAYER_ID, startPreview, tickPreview } from './preview';

interface Team { players: string[]; alive: string[] }
interface GauntletTestState { teams: Team[]; turn: number; height: 'low' | 'high'; deadline: number; finished: boolean }

describe('Garland Gauntlet', () => {
    it('balances teams, rejects invalid moves, and awards the surviving side', () => {
        expect(() => garlandGauntlet.createRound(['one'])).toThrow('2 to 12');
        expect(() => garlandGauntlet.createRound(['one', 'one'])).toThrow('2 to 12');
        let round = garlandGauntlet.createRound(['one', 'two', 'three', 'four', 'five']);
        const data = round.data as GauntletTestState;
        expect(data.teams.map((team) => team.players.length)).toEqual([3, 2]);
        const right = data.height === 'low' ? 'jump' : 'duck', wrong = right === 'jump' ? 'duck' : 'jump';
        expect(garlandGauntlet.play(round, 'spectator', { turn: 0, dodge: right })).toBeNull();
        expect(garlandGauntlet.play(round, data.teams[0]!.players[0]!, { turn: 1, dodge: right })).toBeNull();
        for (const [index, team] of data.teams.entries()) for (const id of team.players) {
            round = garlandGauntlet.play(round, id, { turn: 0, dodge: index === 0 ? right : wrong })!.round;
            expect(garlandGauntlet.play(round, id, { turn: 0, dodge: right })).toBeNull();
        }
        const result = garlandGauntlet.tick!(round, data.deadline - 1)!;
        expect(result.awards).toEqual(Object.fromEntries(data.teams[0]!.players.map((id) => [id, 5])));
        expect(garlandGauntlet.tick!(result.round, data.deadline + 1)).toBeNull();
    });

    it('ties both teams if everyone misses the same sweep', () => {
        const round = garlandGauntlet.createRound(['one', 'two', 'three']);
        const data = round.data as GauntletTestState;
        const result = garlandGauntlet.tick!(round, data.deadline)!;
        expect(result.awards).toEqual(Object.fromEntries(data.teams.flatMap((team) => team.players.map((id) => [id, 2]))));
    });

    it('compares surviving proportions for uneven teams at the final sweep', () => {
        const original = garlandGauntlet.createRound(['one', 'two', 'three', 'four', 'five']);
        const data = original.data as GauntletTestState;
        const round = { ...original, data: { ...data, turn: 7, choices: Object.fromEntries(data.teams.flatMap((team, index) =>
            team.players.map((id, i) => [id, i === 0 || (index === 0 && i === 1) ? (data.height === 'low' ? 'jump' : 'duck') : 'miss']))) } };
        const result = garlandGauntlet.tick!(round, data.deadline)!;
        expect(result.awards).toEqual(Object.fromEntries(data.teams[0]!.players.map((id) => [id, 5])));
    });

    it('completes local preview with computer teammates', () => {
        let preview = startPreview('garland-gauntlet');
        for (let i = 0; i < 8; i++) {
            const data = preview.round!.data as GauntletTestState;
            if (data.finished) break;
            const team = data.teams.find((item) => item.players.includes(PREVIEW_PLAYER_ID))!;
            if (team.alive.includes(PREVIEW_PLAYER_ID)) {
                preview = playPreview(preview, { turn: data.turn, dodge: data.height === 'low' ? 'jump' : 'duck' });
            }
            preview = tickPreview(preview, Date.now());
        }
        expect((preview.round!.data as GauntletTestState).finished).toBe(true);
    });
});
