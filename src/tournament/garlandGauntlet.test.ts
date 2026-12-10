import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { garlandGauntlet } from './garlandGauntlet';
import { playPreview, PREVIEW_PLAYER_ID, startPreview, tickPreview } from './preview';

interface Team { players: string[]; alive: string[] }
interface GauntletTestState {
    teams: Team[]; turn: number; phase: 'ready' | 'sweep'; height: 'low' | 'high'; deadline: number; finished: boolean;
    positions: Record<string, { x: number; z: number }>; choices: Record<string, { dodge: 'jump' | 'duck'; at: number }>;
}
const angle = (point: { x: number; z: number }): number => (Math.atan2(point.z, point.x) + Math.PI * 2) % (Math.PI * 2);

describe('Garland Gauntlet arena', () => {
    beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(10_000); });
    afterEach(() => { vi.useRealTimers(); });

    it('balances seats and validates bounds, pole, rivals, speed and pose actions', () => {
        expect(() => garlandGauntlet.createRound(['one'])).toThrow('2 to 12');
        expect(() => garlandGauntlet.createRound(['one', 'one'])).toThrow('2 to 12');
        expect(() => garlandGauntlet.createRound(Array.from({ length: 13 }, (_, i) => `${i}`))).toThrow('2 to 12');
        const round = garlandGauntlet.createRound(['one', 'two', 'three', 'four', 'five']);
        const data = round.data as GauntletTestState, id = data.teams[0]!.players[0]!, from = data.positions[id]!;
        expect(data.teams.map((team) => team.players.length)).toEqual([3, 2]);
        expect(garlandGauntlet.addPlayer(round, 'late')).toBe(round);
        for (const move of [{ x: Infinity, z: 0 }, { x: 7, z: 0 }, { x: 0, z: 0 }, data.positions[data.teams[1]!.players[0]!]!]) {
            expect(garlandGauntlet.play(round, id, { turn: 0, move })).toBeNull();
        }
        expect(garlandGauntlet.play(round, 'outsider', { turn: 0, dodge: 'jump' })).toBeNull();
        expect(garlandGauntlet.play(round, id, { turn: 1, dodge: 'jump' })).toBeNull();
        expect(garlandGauntlet.play(round, id, { turn: 0, dodge: 'fly' })).toBeNull();
        const moved = garlandGauntlet.play(round, id, { turn: 0, move: { x: from.x * 1.1, z: from.z * 1.1 } })!.round;
        expect(garlandGauntlet.play(moved, id, { turn: 0, move: from })).toBeNull();
        vi.setSystemTime(data.deadline);
        const sweep = garlandGauntlet.tick!(moved, Date.now())!.round;
        const posed = garlandGauntlet.play(sweep, id, { turn: 0, dodge: 'jump' })!.round;
        expect(garlandGauntlet.play(posed, id, { turn: 0, dodge: 'duck' })).toBeNull();
        vi.setSystemTime((sweep.data as GauntletTestState).deadline);
        expect(garlandGauntlet.play(sweep, id, { turn: 0, dodge: 'jump' })).toBeNull();
    });

    it('requires the correct timed pose at each penguin position and awards once', () => {
        const original = garlandGauntlet.createRound(['one', 'two', 'three']);
        vi.setSystemTime((original.data as GauntletTestState).deadline);
        let round = garlandGauntlet.tick!(original, Date.now())!.round;
        const data = round.data as GauntletTestState, correct = data.height === 'low' ? 'jump' : 'duck';
        for (const id of data.teams[0]!.players) {
            const crossing = data.deadline - 4_000 + angle(data.positions[id]!) / (Math.PI * 2) * 4_000;
            vi.setSystemTime(crossing - 350);
            round = garlandGauntlet.play(round, id, { turn: 0, dodge: correct })!.round;
        }
        const result = garlandGauntlet.tick!(round, data.deadline + 1_000)!;
        expect(result.awards).toEqual(Object.fromEntries(data.teams[0]!.players.map((id) => [id, 5])));
        expect(result.placements).toEqual([[data.teams[0]!.players], [data.teams[1]!.players]]);
        expect(garlandGauntlet.tick!(result.round, data.deadline + 100_000)).toBeNull();
    });

    it('compares surviving fractions for uneven teams and ties simultaneous misses', () => {
        const original = garlandGauntlet.createRound(['one', 'two', 'three', 'four', 'five']);
        vi.setSystemTime((original.data as GauntletTestState).deadline);
        const sweep = garlandGauntlet.tick!(original, Date.now())!.round;
        const data = sweep.data as GauntletTestState, correct = data.height === 'low' ? 'jump' : 'duck';
        const round = { ...sweep, data: { ...data, turn: 7, choices: Object.fromEntries(data.teams.flatMap((team, index) =>
            team.players.filter((_, i) => i === 0 || (index === 0 && i === 1)).map((id) => [id, {
                dodge: correct, at: data.deadline - 2_600 + angle(data.positions[id]!) / (Math.PI * 2) * 2_600 - 350
            }]))) } };
        const result = garlandGauntlet.tick!(round, data.deadline)!;
        expect(result.awards).toEqual(Object.fromEntries(data.teams[0]!.players.map((id) => [id, 5])));
        const missed = garlandGauntlet.tick!(sweep, data.deadline)!;
        expect(missed.awards).toEqual(Object.fromEntries(data.teams.flatMap((team) => team.players.map((id) => [id, 2]))));
        expect(missed.placements).toEqual([[data.teams[0]!.players, data.teams[1]!.players]]);
    });

    it('finishes local preview with timed teammate poses', () => {
        let preview = startPreview('garland-gauntlet');
        for (let i = 0; i < 600; i++) {
            vi.advanceTimersByTime(100);
            preview = tickPreview(preview, Date.now());
            const data = preview.round!.data as GauntletTestState;
            if (data.finished) break;
            const length = Math.max(2_200, 4_000 - data.turn * 200);
            const crossing = data.deadline - length + angle(data.positions[PREVIEW_PLAYER_ID]!) / (Math.PI * 2) * length;
            if (data.phase === 'sweep' && !Object.hasOwn(data.choices, PREVIEW_PLAYER_ID) && crossing - Date.now() >= 150 && crossing - Date.now() <= 650) {
                preview = playPreview(preview, { turn: data.turn, dodge: data.height === 'low' ? 'jump' : 'duck' });
            }
        }
        expect((preview.round!.data as GauntletTestState).finished).toBe(true);
        expect(preview.score).toBeGreaterThanOrEqual(5);
    });
});
