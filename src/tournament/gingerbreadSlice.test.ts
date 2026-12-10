import { describe, expect, it } from 'vitest';
import { endpointError, gingerbreadSlice, sliceError, sliceShapes, type SliceState } from './gingerbreadSlice';
import { playPreview, PREVIEW_PLAYER_ID, startPreview } from './preview';

describe('3D Gingerbread Slice', () => {
    it('measures area for arbitrary endpoint lines and asymmetric silhouettes', () => {
        const square = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 100 }, { x: 0, y: 100 }];
        expect(sliceError(square, 50, 50)).toBe(0);
        expect(sliceError(square, 25, 25)).toBe(50);
        for (const shape of sliceShapes) {
            const error = endpointError(shape, { x: 0, z: -4 }, { x: 0, z: 4 });
            expect(error).toBeGreaterThanOrEqual(0); expect(error).toBeLessThanOrEqual(100);
        }
    });
    it('lets two partners move independently and requires both to lock', () => {
        let round = gingerbreadSlice.createRound(['a', 'b', 'c', 'd']);
        const team = (round.data as SliceState).teams[0]!, a = team.players[0]!, b = team.players[1]!;
        expect(gingerbreadSlice.play(round, a, { stage: 0, type: 'move', slot: 1, x: 1, z: 4 })).toBeNull();
        expect(gingerbreadSlice.play(round, a, { stage: 0, type: 'move', slot: 0, x: NaN, z: -4 })).toBeNull();
        round = gingerbreadSlice.play(round, a, { stage: 0, type: 'move', slot: 0, x: 1, z: -4 })!.round;
        round = gingerbreadSlice.play(round, b, { stage: 0, type: 'move', slot: 1, x: -1, z: 4 })!.round;
        round = gingerbreadSlice.play(round, a, { stage: 0, type: 'lock' })!.round;
        expect((round.data as SliceState).teams[0]!.stage).toBe(0);
        expect(gingerbreadSlice.play(round, a, { stage: 0, type: 'lock' })).toBeNull();
        round = gingerbreadSlice.play(round, b, { stage: 0, type: 'lock' })!.round;
        expect((round.data as SliceState).teams[0]!.stage).toBe(1);
    });
    it('uses the tournament sides supplied by the host', () => {
        const round = gingerbreadSlice.createRound(['a', 'b', 'c', 'd'], [['a', 'b'], ['c', 'd']]);
        expect((round.data as SliceState).teams.map((team) => team.players)).toEqual([['a', 'b'], ['c', 'd']]);
    });
    it('completes local preview with partners and awards once', () => {
        let preview = startPreview('gingerbread-slice');
        for (let i = 0; i < 6 && !(preview.round!.data as SliceState).finished; i++) {
            const team = (preview.round!.data as SliceState).teams.find((item) => item.players.includes(PREVIEW_PLAYER_ID))!;
            preview = playPreview(preview, { stage: team.stage, type: 'lock' });
        }
        expect((preview.round!.data as SliceState).finished).toBe(true);
        expect(preview.score).toBe(6);
    });
    it('rotates all twelve players through three partner-held cuts', () => {
        const ids = Array.from({ length: 12 }, (_, i) => `player-${i}`);
        let round = gingerbreadSlice.createRound(ids);
        const participants = new Set<string>();
        let awards: Record<string, number> | undefined;
        for (let stage = 0; stage < 3; stage++) {
            const data = round.data as SliceState;
            for (const team of data.teams) for (let slot = 0; slot < 2; slot++) {
                const id = team.players[stage * 2 + slot]!;
                participants.add(id);
                const result = gingerbreadSlice.play(round, id, { stage, type: 'lock' })!;
                round = result.round; awards = result.awards;
            }
        }
        expect(participants.size).toBe(12);
        expect(awards).toEqual(Object.fromEntries(ids.map((id) => [id, 2])));
        expect(gingerbreadSlice.play(round, ids[0]!, { stage: 3, type: 'lock' })).toBeNull();
    });
    it('allows a solo teammate to hold either endpoint in a two-player match', () => {
        const round = gingerbreadSlice.createRound(['a', 'b']);
        const id = (round.data as SliceState).teams[0]!.players[0]!;
        const result = gingerbreadSlice.play(round, id, { stage: 0, type: 'move', slot: 1, x: 1, z: 4 })!;
        expect((result.round.data as SliceState).teams[0]!.ends[1]).toEqual({ x: 1, z: 4 });
        expect(gingerbreadSlice.play(result.round, id, { stage: 0, type: 'lock' })).not.toBeNull();
    });
});
