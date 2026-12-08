import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getIdentity, loadScores, saveScores } from './storage';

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
        saveScores([{ id: 'a', name: 'Holly', score: 3, connected: true }]);
        expect(loadScores()).toEqual([{ id: 'a', name: 'Holly', score: 3, connected: false }]);
    });
    it('rejects damaged saved scores without replacing them', () => {
        items.set('christmas-game.scores.v1', '{"bad":true}');
        expect(() => loadScores()).toThrow('invalid');
        expect(items.get('christmas-game.scores.v1')).toBe('{"bad":true}');
    });
});
