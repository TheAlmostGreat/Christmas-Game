import { colorNames, festiveColors, fourPlayers, randomColor, type FestiveColor } from './partyArt';
import type { GamePlugin, PlayerGameProps, Round } from './types';

interface LookoutState {
    keeper: string;
    travelers: string[];
    safe: string[];
    round: number;
    lantern: FestiveColor | null;
    choices: Record<string, FestiveColor>;
    caughtLast: number | null;
    finished: boolean;
}

function dataFor(round: Round): LookoutState {
    const data = round.data;
    if (typeof data !== 'object' || data === null || !('keeper' in data) || typeof data.keeper !== 'string'
        || !('travelers' in data) || !Array.isArray(data.travelers) || data.travelers.length !== 3
        || !data.travelers.every((id: unknown) => typeof id === 'string') || !('safe' in data) || !Array.isArray(data.safe)
        || !data.safe.every((id: unknown) => typeof id === 'string')
        || !('round' in data) || typeof data.round !== 'number' || !Number.isInteger(data.round) || data.round < 1 || data.round > 5
        || !('lantern' in data) || (data.lantern !== null && !festiveColors.some((color) => color === data.lantern))
        || !('choices' in data) || typeof data.choices !== 'object' || data.choices === null || Array.isArray(data.choices)
        || !Object.values(data.choices).every((choice: unknown) => festiveColors.some((color) => color === choice))
        || !('caughtLast' in data) || (data.caughtLast !== null && typeof data.caughtLast !== 'number')
        || !('finished' in data) || typeof data.finished !== 'boolean') throw new Error('Invalid Lantern Lookout state.');
    const state = data as LookoutState;
    if (!state.safe.every((id) => state.travelers.includes(id))) throw new Error('Invalid Lantern Lookout state.');
    return state;
}

function LookoutView({ round, playerId, players, send }: PlayerGameProps): React.ReactNode {
    const data = dataFor(round);
    const keeper = data.keeper === playerId;
    const traveler = data.travelers.includes(playerId);
    if (!keeper && !traveler) return <p>This lookout game is underway. You can play in the next game.</p>;
    const alive = data.safe.includes(playerId);
    const canChoose = !data.finished && (keeper ? data.lantern === null : alive && data.lantern !== null && !Object.hasOwn(data.choices, playerId));
    const winner = data.safe.length === 0 ? keeper : traveler;
    const display = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    return <>
        <p>{keeper ? 'You are the lookout. Pick a lantern color to catch travelers choosing it.' : 'You are a traveler. Avoid the lookout’s lantern!'}
            {' '}After four rounds, the lookout wins if all travelers are caught; otherwise the traveler team wins. Each winner earns 5 points.</p>
        <p><strong>Round {Math.min(data.round, 4)} of 4 · Travelers safe: {data.safe.length} / 3</strong></p>
        <p>Lookout: {display(data.keeper)}<br />Travelers: {data.travelers.map(display).join(', ')}</p>
        {data.caughtLast !== null && <p role="status">Last round: {data.caughtLast} {data.caughtLast === 1 ? 'traveler' : 'travelers'} caught.</p>}
        {data.finished ? <p role="status">{winner ? 'Your side wins!' : 'The other side wins!'}</p>
            : traveler && !alive ? <p role="status">You were caught. Cheer on your teammates!</p>
                : canChoose ? <>
                    <div className="party-prompt">{keeper ? 'Choose your lantern' : 'Choose a path'}</div>
                    <div className="party-choices">
                        {festiveColors.map((color) => <button key={color} className="party-choice" onClick={() => { send({ round: data.round, color }); }}>
                            <span className={`lantern lantern-${color}`} aria-hidden="true">✦</span><span>{colorNames[color]}</span>
                        </button>)}
                    </div>
                </> : <p role="status">{keeper && data.lantern !== null ? 'Lantern set. Waiting for the travelers.' : traveler && data.lantern === null ? 'Waiting for the lookout.' : 'Choice saved. Waiting for the other travelers.'}</p>}
    </>;
}

export const lanternLookout: GamePlugin = {
    id: 'lantern-lookout',
    name: 'Lantern Lookout',
    mode: '1v3',
    playerCount: 4,
    createRound: (ids) => {
        const [keeper, ...travelers] = fourPlayers(ids);
        return { id: crypto.randomUUID(), gameId: 'lantern-lookout', data: { keeper: keeper!, travelers, safe: [...travelers], round: 1, lantern: null, choices: {}, caughtLast: null, finished: false } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = dataFor(round);
        if (data.finished || typeof action !== 'object' || action === null || !('round' in action) || action.round !== data.round
            || !('color' in action) || typeof action.color !== 'string' || !festiveColors.some((color) => color === action.color)) return null;
        const color = festiveColors.find((item) => item === action.color)!;
        if (playerId === data.keeper) {
            if (data.lantern !== null) return null;
            return { round: { ...round, data: { ...data, lantern: color } }, points: 0 };
        }
        if (data.lantern === null || !data.safe.includes(playerId) || Object.hasOwn(data.choices, playerId)) return null;
        const choices = { ...data.choices, [playerId]: color };
        if (!data.safe.every((id) => Object.hasOwn(choices, id))) return { round: { ...round, data: { ...data, choices } }, points: 0 };
        const safe = data.safe.filter((id) => choices[id] !== data.lantern);
        const finished = safe.length === 0 || data.round === 4;
        const awards: Record<string, number> = {};
        if (finished) for (const id of safe.length === 0 ? [data.keeper] : data.travelers) awards[id] = 5;
        return {
            round: { ...round, data: { ...data, safe, choices: {}, lantern: null, round: data.round + 1, caughtLast: data.safe.length - safe.length, finished } },
            points: 0, ...(finished ? { awards } : {})
        };
    },
    previewBotAction: (round, id) => {
        const data = dataFor(round);
        if (data.finished) return null;
        if (id === data.keeper ? data.lantern !== null : data.lantern === null || !data.safe.includes(id) || Object.hasOwn(data.choices, id)) return null;
        return { round: data.round, color: randomColor() };
    },
    PlayerView: LookoutView
};
