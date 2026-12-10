import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getIdentity, loadScores, saveAvatar, saveScores, saveScoresIfChanged } from './storage';

const items = new Map<string, string>();
vi.stubGlobal('localStorage', {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => { items.set(key, value); }
});

beforeEach(() => { items.clear(); });

describe('browser persistence', () => {
    it('keeps the same generated identity', () => {
        expect(getIdentity().id).toBe(getIdentity().id);
    });
    it('restores scores with all players offline', () => {
        saveScores([{ id: 'a', name: 'Holly', score: 3, connected: true, avatarId: 'julia-2' }]);
        expect(loadScores()).toEqual([{ id: 'a', name: 'Holly', score: 3, connected: false, avatarId: 'julia-2' }]);
    });
    it('persists tournament team assignments with scores', () => {
        saveScores([{ id: 'a', name: 'Holly', score: 6, connected: true, avatarId: null, teamId: 'pair' }]);
        expect(loadScores()).toEqual([{ id: 'a', name: 'Holly', score: 6, connected: false, avatarId: null, teamId: 'pair' }]);
    });
    it('only writes when persisted player data changes', () => {
        const players = [{ id: 'a', name: 'Holly', score: 3, connected: true, avatarId: null }];
        const write = vi.spyOn(localStorage, 'setItem');
        saveScores(players);
        for (let tick = 0; tick < 100; tick++) {
            expect(saveScoresIfChanged(players, [{ ...players[0]!, connected: false }])).toBe(false);
        }
        expect(write).toHaveBeenCalledTimes(1);
        for (const change of [
            { score: 4 }, { name: 'Ivy' }, { id: 'b' }, { avatarId: 'julia-1' as const }, { teamId: 'pair' }
        ]) {
            expect(saveScoresIfChanged(players, [{ ...players[0]!, ...change }])).toBe(true);
        }
        expect(saveScoresIfChanged(players, [])).toBe(true);
        expect(write).toHaveBeenCalledTimes(7);
        write.mockRestore();
    });
    it('remembers the chosen avatar with the player identity', () => {
        saveAvatar('julia-1');
        expect(getIdentity().avatarId).toBe('julia-1');
    });
    it('restores scores saved before avatar selection was added', () => {
        items.set('christmas-game.scores.v1', JSON.stringify([{ id: 'a', name: 'Holly', score: 3 }]));
        expect(loadScores()).toEqual([{ id: 'a', name: 'Holly', score: 3, connected: false, avatarId: null }]);
    });
    it('rejects invalid stored avatars without replacing saved scores', () => {
        const stored = JSON.stringify([{ id: 'a', name: 'Holly', score: 3, avatarId: 'invalid' }]);
        items.set('christmas-game.scores.v1', stored);
        expect(() => loadScores()).toThrow('invalid');
        expect(items.get('christmas-game.scores.v1')).toBe(stored);
    });
    it('rejects damaged saved scores without replacing them', () => {
        items.set('christmas-game.scores.v1', '{"bad":true}');
        expect(() => loadScores()).toThrow('invalid');
        expect(items.get('christmas-game.scores.v1')).toBe('{"bad":true}');
    });
});
