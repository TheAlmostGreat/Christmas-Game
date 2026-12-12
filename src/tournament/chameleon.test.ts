import { describe, expect, it } from 'vitest';
import { CHAMELEON_CATEGORIES, chameleon } from './chameleon';
import { playPreview, PREVIEW_PLAYER_ID, startPreview } from './preview';
import { rankCompetitors } from './scoring';
import type { Round } from './types';

const players = ['one', 'two', 'three', 'four'];
interface Data {
    players: string[];
    chameleon: string;
    secret: string;
    words: string[];
    phase: string;
    winner: string | null;
    roundNumber: number;
    roundWins: Record<string, number>;
}
const data = (round: Round): Data => round.data as Data;

function clues(round: Round): Round {
    for (const id of players) round = chameleon.play(round, id, { type: 'clue', clue: 'winter' })!.round;
    return round;
}

function finishWithGroupWin(round: Round) {
    const { chameleon: spy, secret, words } = data(round);
    for (const id of players) round = chameleon.play(round, id, { type: 'clue', clue: 'winter' })!.round;
    for (const id of players) {
        const target = id === spy ? players.find((player) => player !== spy)! : spy;
        const result = chameleon.play(round, id, { type: 'vote', target })!;
        round = result.round;
    }
    return chameleon.play(round, spy, { type: 'guess', word: words.find((word) => word !== secret) })!;
}

describe('Chameleon', () => {
    it('offers 16 options in every category', () => {
        expect(CHAMELEON_CATEGORIES.map((category) => category.words)).toHaveLength(4);
        expect(CHAMELEON_CATEGORIES.every((category) => category.words.length === 16)).toBe(true);
        expect(data(chameleon.createRound(players)).words).toHaveLength(16);
    });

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
        expect(result.awards).toBeUndefined();
        expect(result.placements).toBeUndefined();
        expect(data(result.round)).toMatchObject({ phase: 'between', winner: 'group', roundWins: Object.fromEntries(group.map((id) => [id, 1])) });
        expect(chameleon.play(result.round, spy, { type: 'guess', word: secret })).toBeNull();
        expect(chameleon.playerRound!(result.round, spy).data).toMatchObject({ secret, chameleon: spy });
    });

    it('awards the Chameleon for a correct guess or a tied vote', () => {
        let round = clues(chameleon.createRound(players));
        const { chameleon: spy, secret } = data(round);
        const group = players.filter((id) => id !== spy);
        for (const id of group) round = chameleon.play(round, id, { type: 'vote', target: spy })!.round;
        round = chameleon.play(round, spy, { type: 'vote', target: group[0] })!.round;
        const caught = chameleon.play(round, spy, { type: 'guess', word: secret })!;
        expect(caught.awards).toBeUndefined();
        expect(data(caught.round)).toMatchObject({ phase: 'between', winner: 'chameleon', roundWins: { [spy]: 1 } });

        round = clues(chameleon.createRound(players));
        for (const [index, id] of players.entries()) {
            const result = chameleon.play(round, id, { type: 'vote', target: players[index ^ 1] })!;
            round = result.round;
            if (index === 3) {
                expect(result.awards).toBeUndefined();
                expect(result.placements).toBeUndefined();
            }
        }
        expect(data(round)).toMatchObject({ phase: 'between', winner: 'chameleon' });
    });

    it('awards the Chameleon when the group accuses an innocent player', () => {
        let round = clues(chameleon.createRound(players));
        const spy = data(round).chameleon;
        const innocent = players.find((id) => id !== spy)!;
        const voters = players.filter((id) => id !== innocent);
        for (const id of voters) round = chameleon.play(round, id, { type: 'vote', target: innocent })!.round;
        const result = chameleon.play(round, innocent, { type: 'vote', target: spy })!;
        expect(result.awards).toBeUndefined();
        expect(result.placements).toBeUndefined();
        expect(data(result.round)).toMatchObject({ phase: 'between', winner: 'chameleon', roundWins: { [spy]: 1 } });
    });

    it('runs three rounds and reports tournament placements only after the last round', () => {
        let round = chameleon.createRound(players);
        const chameleons: string[] = [];

        for (let roundNumber = 1; roundNumber <= 3; roundNumber++) {
            chameleons.push(data(round).chameleon);
            const result = finishWithGroupWin(round);
            round = result.round;
            if (roundNumber < 3) {
                expect(result.placements).toBeUndefined();
                expect(data(round)).toMatchObject({ phase: 'between', roundNumber });
                round = chameleon.play(round, players[0]!, { type: 'ready' })!.round;
                expect(data(round)).toMatchObject({ phase: 'between', ready: [players[0]] });
                expect(chameleon.play(round, players[0]!, { type: 'ready' })).toBeNull();
                for (const id of players.slice(1)) round = chameleon.play(round, id, { type: 'ready' })!.round;
                expect(data(round)).toMatchObject({ phase: 'clues', roundNumber: roundNumber + 1 });
            } else {
                const wins = Object.fromEntries(players.map((id) => [id, 3 - chameleons.filter((spy) => spy === id).length]));
                expect(data(round)).toMatchObject({ phase: 'finished', roundNumber, roundWins: wins });
                expect(result.placements).toEqual(rankCompetitors(data(round).players.map((id) => ({ players: [id], value: wins[id]! }))));
            }
        }
    });

    it('can finish in local preview', () => {
        let preview = startPreview('chameleon');
        for (let roundNumber = 1; roundNumber <= 3; roundNumber++) {
            for (let attempt = 0; attempt < 10 && data(preview.round!).phase !== 'between' && data(preview.round!).phase !== 'finished'; attempt++) {
                const current = data(preview.round!);
                const view = chameleon.playerRound!(preview.round!, PREVIEW_PLAYER_ID).data as { role: string; words: string[] };
                if (current.phase === 'clues') preview = playPreview(preview, { type: 'clue', clue: 'winter' });
                else if (current.phase === 'vote') {
                    const target = current.players.find((id) => id !== PREVIEW_PLAYER_ID)!;
                    preview = playPreview(preview, { type: 'vote', target });
                } else if (current.phase === 'guess' && view.role === 'chameleon') {
                    preview = playPreview(preview, { type: 'guess', word: view.words[0] });
                }
            }
            expect(data(preview.round!).phase).toBe(roundNumber === 3 ? 'finished' : 'between');
            if (roundNumber < 3) preview = playPreview(preview, { type: 'ready' });
        }
    });
});
