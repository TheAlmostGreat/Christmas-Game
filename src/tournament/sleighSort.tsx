import { colorNames, Present, randomColor, type FestiveColor } from './partyArt';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/flash-games.css';

interface SortPlayer { turn: number; gifts: FestiveColor[]; streak: number; score: number }
interface SortState { requests: FestiveColor[]; refills: FestiveColor[]; initial: FestiveColor[]; players: Record<string, SortPlayer> }
const state = (round: Round): SortState => round.data as SortState;
const newPlayer = (initial: FestiveColor[]): SortPlayer => ({ turn: 0, gifts: [...initial], streak: 0, score: 0 });

function SleighSortView({ round, playerId, send }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const player = data.players[playerId];
    if (!player) return <p>Your sleigh is being loaded.</p>;
    const request = data.requests[player.turn];
    return <section className="flash-game">
        <p><strong>Sleigh Sort · {player.turn}/8 deliveries · {player.score} points · streak {player.streak}</strong></p>
        <p>Pick a gift for each house. A matching colour earns 2 points, plus 1 for a matching streak. Save colours for upcoming houses!</p>
        {request ? <>
            <div className="flash-request">
                <span aria-hidden="true">⌂</span> This house wants <strong>{colorNames[request]}</strong>
                <small>Coming up: {data.requests.slice(player.turn + 1, player.turn + 3).map((color) => colorNames[color]).join(', ') || 'last house'}</small>
            </div>
            <p>Choose one of your three gifts. The empty slot is refilled after delivery.</p>
            <div className="flash-gifts">
                {player.gifts.map((color, index) => <button key={index} type="button" onClick={() => { send({ turn: player.turn, slot: index }); }}>
                    <Present color={color} /><span>{colorNames[color]}</span>
                </button>)}
            </div>
        </> : <p role="status">All houses visited! Final score: {player.score}.</p>}
    </section>;
}

export const sleighSort: GamePlugin = {
    id: 'sleigh-sort',
    name: 'Sleigh Sort',
    createRound: (ids) => {
        const initial = Array.from({ length: 3 }, randomColor);
        return {
            id: crypto.randomUUID(), gameId: 'sleigh-sort',
            data: {
                initial, requests: Array.from({ length: 8 }, randomColor),
                refills: Array.from({ length: 8 }, randomColor),
                players: Object.fromEntries([...new Set(ids)].map((id) => [id, newPlayer(initial)]))
            }
        };
    },
    addPlayer: (round, id) => {
        const data = state(round);
        return Object.hasOwn(data.players, id) ? round : { ...round, data: { ...data, players: { ...data.players, [id]: newPlayer(data.initial) } } };
    },
    play: (round, id, action) => {
        const data = state(round);
        const player = Object.hasOwn(data.players, id) ? data.players[id] : undefined;
        if (!player || player.turn >= data.requests.length || typeof action !== 'object' || action === null
            || !('turn' in action) || action.turn !== player.turn || !('slot' in action)
            || typeof action.slot !== 'number' || !Number.isInteger(action.slot) || action.slot < 0 || action.slot >= player.gifts.length) return null;
        const matching = player.gifts[action.slot] === data.requests[player.turn];
        const points = matching ? 2 + (player.streak > 0 ? 1 : 0) : 0;
        const gifts = [...player.gifts];
        gifts[action.slot] = data.refills[player.turn]!;
        const next = { turn: player.turn + 1, gifts, streak: matching ? player.streak + 1 : 0, score: player.score + points };
        return { round: { ...round, data: { ...data, players: { ...data.players, [id]: next } } }, points };
    },
    PlayerView: SleighSortView
};
