import { describe, expect, it } from 'vitest';
import { beginBriefing, briefingReady, cancelBriefing, markReady } from './briefing';
import type { Tournament } from './types';

const base: Tournament = {
    gameId: 'ice-bump', round: null,
    players: ['a', 'b', 'c'].map((id) => ({ id, name: id, score: 0, connected: true, avatarId: null }))
};

describe('game briefing', () => {
    it('starts only once every connected briefed player is ready', () => {
        let state = beginBriefing(base, 'ice-bump', ['a', 'b']);
        expect(briefingReady(state)).toBe(false);
        state = markReady(state, 'a');
        expect(briefingReady(state)).toBe(false);
        expect(markReady(state, 'c')).toBe(state);
        state = markReady(state, 'b');
        expect(briefingReady(state)).toBe(true);
        expect(cancelBriefing(state).briefing).toBeUndefined();
    });

    it('ignores players who disconnect while waiting', () => {
        const state = markReady(beginBriefing(base, 'ice-bump', ['a', 'b']), 'a');
        const dropped = { ...state, players: state.players.map((p) => p.id === 'b' ? { ...p, connected: false } : p) };
        expect(briefingReady(dropped)).toBe(true);
    });
});
