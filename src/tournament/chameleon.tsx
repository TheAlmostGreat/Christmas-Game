import { useState } from 'react';
import { fourPlayers } from './partyArt';
import ChameleonArt from './chameleonArt';
import { rankCompetitors } from './scoring';
import type { GamePlugin, PlayerGameProps, Round } from './types';

const categories = [
    { name: 'Holiday treats', words: ['Gingerbread', 'Candy cane', 'Fruitcake', 'Hot chocolate', 'Eggnog', 'Cookies', 'Peppermint', 'Pudding'] },
    { name: 'Winter things', words: ['Snowman', 'Icicle', 'Sled', 'Scarf', 'Snowflake', 'Fireplace', 'Mittens', 'Skates'] },
    { name: 'Animals', words: ['Penguin', 'Reindeer', 'Fox', 'Polar bear', 'Owl', 'Seal', 'Rabbit', 'Wolf'] },
    { name: 'Celebrations', words: ['Birthday', 'Wedding', 'Parade', 'Fireworks', 'Carnival', 'Picnic', 'Concert', 'Festival'] }
];

function randomItem<T>(items: readonly T[]): T {
    if (items.length === 0) throw new Error('Cannot choose from an empty list.');
    const range = 0x1_0000_0000;
    const limit = Math.floor(range / items.length) * items.length;
    const random = new Uint32Array(1);
    do crypto.getRandomValues(random); while (random[0]! >= limit);
    return items[random[0]! % items.length]!;
}

type Phase = 'clues' | 'vote' | 'guess' | 'finished';
interface State {
    players: string[];
    category: string;
    words: string[];
    secret: string;
    chameleon: string;
    clues: Record<string, string>;
    votes: Record<string, string>;
    phase: Phase;
    accused: string | null;
    guess: string | null;
    winner: 'group' | 'chameleon' | null;
}
interface ViewState {
    players: string[];
    category: string;
    words: string[];
    clues: Record<string, string>;
    phase: Phase;
    accused: string | null;
    guess: string | null;
    winner: State['winner'];
    voted: string[];
    role: 'chameleon' | 'group' | 'spectator';
    secret: string | null;
    chameleon: string | null;
}

function state(round: Round): State {
    return round.data as State;
}

function viewRound(round: Round, playerId: string): Round {
    const data = state(round);
    const participant = data.players.includes(playerId);
    const finished = data.phase === 'finished';
    const role = !participant ? 'spectator' : playerId === data.chameleon ? 'chameleon' : 'group';
    const view: ViewState = {
        players: data.players, category: data.category, words: data.words, clues: data.clues,
        phase: data.phase, accused: data.accused, guess: data.guess, winner: data.winner,
        voted: Object.keys(data.votes), role,
        secret: finished || role === 'group' ? data.secret : null,
        chameleon: finished ? data.chameleon : null
    };
    return { ...round, data: view };
}

function ChameleonView({ round, playerId, players, send }: PlayerGameProps): React.ReactNode {
    const data = round.data as ViewState;
    const [clue, setClue] = useState('');
    const display = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    if (data.role === 'spectator') return <p>This game is underway. You can play in the next game.</p>;
    return <>
        <div className="chameleon-header">
            <div><span className="badge green">A GAME OF BLUFFS</span><p>Everyone sees the category, but only the Chameleon doesn't know the secret word. Give one-word clues, discuss, and vote. If caught, the Chameleon gets one guess to steal the win.</p></div>
            <ChameleonArt />
        </div>
        <div className="chameleon-board">
            <span className="eyebrow">CATEGORY</span>
            <h3>{data.category}</h3>
            <div className="chameleon-words">{data.words.map((word) => <span key={word}>{word}</span>)}</div>
        </div>
        <div className="chameleon-role">
            <span className="eyebrow">YOUR PRIVATE CARD</span>
            <p><strong>{data.role === 'chameleon' ? 'You are the Chameleon. Blend in!' : `Your secret word: ${data.secret}`}</strong></p>
            <span>Keep this screen private.</span>
        </div>
        {data.phase === 'clues' && !Object.hasOwn(data.clues, playerId) && <form className="chameleon-clue" onSubmit={(event) => {
            event.preventDefault();
            if (/^\S{1,30}$/u.test(clue.trim())) send({ type: 'clue', clue: clue.trim() });
        }}>
            <label htmlFor="chameleon-clue">Your one-word clue</label>
            <input id="chameleon-clue" value={clue} onChange={(event) => { setClue(event.target.value); }} maxLength={30} pattern="\S{1,30}" title="Enter one word without spaces." required />
            <button type="submit">Give clue</button>
        </form>}
        <h3>Clues</h3>
        <ul>{data.players.map((id) => <li key={id}><strong>{display(id)}:</strong> {data.clues[id] ?? 'Waiting…'}</li>)}</ul>
        {data.phase === 'clues' && Object.hasOwn(data.clues, playerId) && <p role="status">Clue submitted. Waiting for the others.</p>}
        {data.phase === 'vote' && <>
            <p>Discuss the clues, then vote for who you think is the Chameleon. You cannot vote for yourself. A tie lets the Chameleon escape.</p>
            {data.voted.includes(playerId) ? <p role="status">Vote submitted. Waiting for the others ({data.voted.length}/{data.players.length}).</p> :
                <div className="game-actions">{data.players.filter((id) => id !== playerId).map((id) =>
                    <button key={id} onClick={() => { send({ type: 'vote', target: id }); }}>Vote for {display(id)}</button>)}</div>}
        </>}
        {data.phase === 'guess' && <>
            <p role="status">{display(data.accused!)} was caught! The Chameleon gets one guess at the secret word.</p>
            {data.role === 'chameleon' && <div className="game-actions">{data.words.map((word) =>
                <button key={word} onClick={() => { send({ type: 'guess', word }); }}>{word}</button>)}</div>}
        </>}
        {data.phase === 'finished' && <p role="status"><strong>{data.winner === 'group' ? 'The group wins!' : 'The Chameleon wins!'}</strong>
            {' '}{data.accused === null ? 'The vote was tied. ' : data.accused !== data.chameleon ? `${display(data.accused)} was accused. ` : ''}
            The Chameleon was {display(data.chameleon!)}. The secret word was {data.secret}.
            {data.guess && ` The guess was ${data.guess}.`}</p>}
    </>;
}

export const chameleon: GamePlugin = {
    instructions: 'Give a one-word clue, discuss, and vote for the Chameleon. If caught, the Chameleon can still win by guessing the secret word.',
    id: 'chameleon',
    name: 'Chameleon',
    playerCount: 4,
    createRound: (ids) => {
        const players = fourPlayers(ids);
        const category = randomItem(categories);
        const secret = randomItem(category.words);
        const data: State = { players, category: category.name, words: category.words, secret, chameleon: randomItem(players), clues: {}, votes: {}, phase: 'clues', accused: null, guess: null, winner: null };
        return { id: crypto.randomUUID(), gameId: 'chameleon', data };
    },
    addPlayer: (round) => round,
    playerRound: viewRound,
    play: (round, playerId, action) => {
        const data = state(round);
        if (!data.players.includes(playerId) || typeof action !== 'object' || action === null || !('type' in action)) return null;
        if (data.phase === 'clues' && action.type === 'clue' && 'clue' in action && typeof action.clue === 'string'
            && /^\S{1,30}$/u.test(action.clue) && !Object.hasOwn(data.clues, playerId)) {
            const clues = { ...data.clues, [playerId]: action.clue };
            return { round: { ...round, data: { ...data, clues, phase: Object.keys(clues).length === data.players.length ? 'vote' : 'clues' } }, points: 0 };
        }
        if (data.phase === 'vote' && action.type === 'vote' && 'target' in action && typeof action.target === 'string'
            && data.players.includes(action.target) && action.target !== playerId && !Object.hasOwn(data.votes, playerId)) {
            const votes = { ...data.votes, [playerId]: action.target };
            if (Object.keys(votes).length < data.players.length) return { round: { ...round, data: { ...data, votes } }, points: 0 };
            const counts = data.players.map((id) => ({ id, count: Object.values(votes).filter((vote) => vote === id).length }));
            const max = Math.max(...counts.map((item) => item.count));
            const leaders = counts.filter((item) => item.count === max);
            const accused = leaders.length === 1 ? leaders[0]!.id : null;
            if (accused === data.chameleon) return { round: { ...round, data: { ...data, votes, accused, phase: 'guess' } }, points: 0 };
            const placements = rankCompetitors(data.players.map((id) => ({ players: [id], value: Number(id === data.chameleon) })));
            return { round: { ...round, data: { ...data, votes, accused, phase: 'finished', winner: 'chameleon' } }, points: 0, awards: { [data.chameleon]: 5 }, placements };
        }
        if (data.phase === 'guess' && playerId === data.chameleon && action.type === 'guess' && 'word' in action
            && typeof action.word === 'string' && data.words.includes(action.word)) {
            const winner = action.word === data.secret ? 'chameleon' : 'group';
            const winners = winner === 'chameleon' ? [data.chameleon] : data.players.filter((id) => id !== data.chameleon);
            const placements = rankCompetitors(data.players.map((id) => ({ players: [id], value: Number(winners.includes(id)) })));
            return { round: { ...round, data: { ...data, guess: action.word, phase: 'finished', winner } }, points: 0, awards: Object.fromEntries(winners.map((id) => [id, 5])), placements };
        }
        return null;
    },
    previewBotAction: (round, playerId) => {
        const data = state(round);
        if (!data.players.includes(playerId)) return null;
        if (data.phase === 'clues' && !Object.hasOwn(data.clues, playerId)) return { type: 'clue', clue: ['familiar', 'classic', 'popular'][data.players.indexOf(playerId) % 3] };
        if (data.phase === 'vote' && !Object.hasOwn(data.votes, playerId)) {
            const choices = data.players.filter((id) => id !== playerId);
            return { type: 'vote', target: choices[Math.floor(Math.random() * choices.length)] };
        }
        if (data.phase === 'guess' && playerId === data.chameleon) return { type: 'guess', word: data.words[Math.floor(Math.random() * data.words.length)] };
        return null;
    },
    PlayerView: ChameleonView
};
