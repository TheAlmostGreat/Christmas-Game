import { describe, expect, it } from 'vitest';
import { games, getGame, randomGame } from './games';
import { holidayQuiz } from './quiz';

describe('game plugins', () => {
    it('selects a registered game and rejects unknown plugins', () => {
        expect(games).toContain(randomGame());
        expect(randomGame(games[0]!.id).id).not.toBe(games[0]!.id);
        expect(() => getGame('unknown')).toThrow('Unknown game');
    });
    it('offers only the retained and newly added games', () => {
        expect(games.map((game) => game.id).sort()).toEqual([
            'ice-bump', 'holiday-rooms', 'chameleon', 'merry-mug-match', 'present-pop',
            'gingerbread-slice', 'solstice-sled', 'jingle-jump', 'workshop-wander',
            'garland-gauntlet', 'penguin-parade', 'ice-chipper', 'elf-escape', 'festive-fighters'
        ].sort());
    });
    it('scores one answer per player', () => {
        const round = holidayQuiz.createRound(['player']);
        const first = holidayQuiz.play(round, 'player', 0);
        expect(first).not.toBeNull();
        expect(holidayQuiz.play(first!.round, 'player', 0)).toBeNull();
    });
});
