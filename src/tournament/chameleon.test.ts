import { describe, expect, it } from 'vitest';
import { chameleon } from './chameleon';
import { playPreview, PREVIEW_PLAYER_ID, startPreview } from './preview';
import type { Round } from './types';

const players = ['one', 'two', 'three', 'four'];
interface Data { players: string[]; chameleon: string; secret: string; words: string[]; phase: string; winner: string | null }
const data = (round: Round): Data => round.data as Data;

function clues(round: Round): Round {
    for (const id of players) round = chameleon.play(round, id, { type: 'clue', clue: 'winter' })!.round;
    return round;
}

describe('Chameleon', () => {
    it('sends each player only their own secret and hides votes', () => {
        const round = chameleon.createRound(players);
        const { chameleon: spy, secret } = data(round);
        const group = players.find((id) => id !== spy)!;
        const spyView = chameleon.playerRound!(round, spy).data;
        expect(spyView).toMatchObject({ role: 'chameleon', secret: null, chameleon: null });
        expect(chameleon.playerRound!(round, group).data).toMatchObject({ role: 'group', secret, chameleon: null });
        expect(chameleon.playerRound!(round, 'late').data).toMatchObject({ role: 'spectator', secret: null, chameleon: null });
        const voted = chameleon.play(clues(round), group, { type: 'vote', target: spy })!.round;
        expect(chameleon.playerRound!(voted, spy).data).not.toHaveProperty('votes');
        expect(chameleon.playerRound!(voted, spy).data).toHaveProperty('voted', [group]);
    });

    it('validates actions and awards the group if the caught Chameleon guesses wrong', () => {
        let round = chameleon.createRound(players);
        const { chameleon: spy, secret, words } = data(round);
        const group = players.filter((id) => id !== spy);
        expect(() => chameleon.createRound(players.slice(0, 3))).toThrow();
        expect(chameleon.play(round, 'late', { type: 'clue', clue: 'hi' })).toBeNull();
        expect(chameleon.play(round, spy, { type: 'clue', clue: 'two words' })).toBeNull();
        round = chameleon.play(round, spy, { type: 'clue', clue: 'winter' })!.round;
        expect(chameleon.play(round, spy, { type: 'clue', clue: 'again' })).toBeNull();
        for (const id of group) round = chameleon.play(round, id, { type: 'clue', clue: 'winter' })!.round;
        expect(chameleon.play(round, spy, { type: 'vote', target: spy })).toBeNull();
        for (const id of group) round = chameleon.play(round, id, { type: 'vote', target: spy })!.round;
        expect(chameleon.play(round, group[0]!, { type: 'vote', target: spy })).toBeNull();
        round = chameleon.play(round, spy, { type: 'vote', target: group[0] })!.round;
        expect(data(round).phase).toBe('guess');
        expect(chameleon.play(round, group[0]!, { type: 'guess', word: secret })).toBeNull();
        expect(chameleon.play(round, spy, { type: 'guess', word: 'not an option' })).toBeNull();
        const result = chameleon.play(round, spy, { type: 'guess', word: words.find((word) => word !== secret) })!;
        expect(result.awards).toEqual(Object.fromEntries(group.map((id) => [id, 5])));
        expect(result.placements).toEqual([data(round).players.filter((id) => id !== spy).map((id) => [id]), [[spy]]]);
        expect(data(result.round).winner).toBe('group');
        expect(chameleon.play(result.round, spy, { type: 'guess', word: secret })).toBeNull();
        expect(chameleon.playerRound!(result.round, spy).data).toMatchObject({ secret, chameleon: spy });
    });

    it('awards the Chameleon for a correct guess or a tied vote', () => {
        let round = clues(chameleon.createRound(players));
        const { chameleon: spy, secret } = data(round);
        const group = players.filter((id) => id !== spy);
        for (const id of group) round = chameleon.play(round, id, { type: 'vote', target: spy })!.round;
        round = chameleon.play(round, spy, { type: 'vote', target: group[0] })!.round;
        expect(chameleon.play(round, spy, { type: 'guess', word: secret })!.awards).toEqual({ [spy]: 5 });

        round = clues(chameleon.createRound(players));
        const spy2 = data(round).chameleon;
        for (const [index, id] of players.entries()) {
            const result = chameleon.play(round, id, { type: 'vote', target: players[index ^ 1] })!;
            round = result.round;
            if (index === 3) expect(result.awards).toEqual({ [spy2]: 5 });
        }
        expect(data(round)).toMatchObject({ phase: 'finished', winner: 'chameleon' });
    });

    it('awards the Chameleon when the group accuses an innocent player', () => {
        let round = clues(chameleon.createRound(players));
        const spy = data(round).chameleon;
        const innocent = players.find((id) => id !== spy)!;
        const voters = players.filter((id) => id !== innocent);
        for (const id of voters) round = chameleon.play(round, id, { type: 'vote', target: innocent })!.round;
        const result = chameleon.play(round, innocent, { type: 'vote', target: spy })!;
        expect(result.awards).toEqual({ [spy]: 5 });
        expect(data(result.round)).toMatchObject({ phase: 'finished', winner: 'chameleon' });
    });

    it('can finish in local preview', () => {
        let preview = startPreview('chameleon');
        preview = playPreview(preview, { type: 'clue', clue: 'winter' });
        const choices = data(preview.round!).players.filter((id) => id !== PREVIEW_PLAYER_ID);
        preview = playPreview(preview, { type: 'vote', target: choices[0] });
        if (data(preview.round!).phase === 'guess') preview = playPreview(preview, { type: 'guess', word: data(preview.round!).words[0] });
        expect(data(preview.round!).phase).toBe('finished');
    });
});
