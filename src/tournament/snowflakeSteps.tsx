import { useState } from 'react';
import { colorNames, festiveColors, randomColor, type FestiveColor } from './partyArt';
import type { GamePlugin, PlayerGameProps, Round } from './types';

interface SnowState {
    pattern: FestiveColor[];
    players: Record<string, { step: number; score: number }>;
}

function dataFor(round: Round): SnowState {
    const data = round.data;
    if (typeof data !== 'object' || data === null || !('pattern' in data) || !Array.isArray(data.pattern) || data.pattern.length !== 5
        || !data.pattern.every((color: unknown) => festiveColors.some((item) => item === color))
        || !('players' in data) || typeof data.players !== 'object' || data.players === null || Array.isArray(data.players)
        || !Object.values(data.players).every((player: unknown) => typeof player === 'object' && player !== null
            && 'step' in player && typeof player.step === 'number' && Number.isInteger(player.step) && player.step >= 0 && player.step <= 5
            && 'score' in player && typeof player.score === 'number' && Number.isInteger(player.score) && player.score >= 0 && player.score <= player.step))
        throw new Error('Invalid Snowflake Steps state.');
    return data as SnowState;
}

function SnowflakeStepsView({ round, playerId, send }: PlayerGameProps): React.ReactNode {
    const [ready, setReady] = useState(false);
    const data = dataFor(round);
    const player = data.players[playerId];
    if (!player) return <p>Your snow path is being prepared.</p>;
    if (player.step >= data.pattern.length) return <p role="status">Snow path complete! You earned {player.score} points. Wait for the host to end the game.</p>;
    return <>
        <p>Study the snowflake path, then repeat its five colors from memory. Each correct step earns one point.</p>
        <p><strong>Step {player.step + 1} of 5 · Points: {player.score}</strong></p>
        {!ready && player.step === 0 ? <>
            <div className="snow-path" aria-label="Snowflake path">
                {data.pattern.map((color, index) => <div key={index}><span className={`snowflake snowflake-${color}`} aria-hidden="true">✦</span><span>{colorNames[color]}</span></div>)}
            </div>
            <button onClick={() => { setReady(true); }}>I&apos;m ready</button>
        </> : <>
        <div className="party-prompt">Which color was snowflake <strong>{player.step + 1}</strong>?</div>
        <div className="party-choices">
            {festiveColors.map((color) => <button key={color} className="party-choice" onClick={() => { send({ step: player.step, color }); }}>
                <span className={`snowflake snowflake-${color}`} aria-hidden="true">✦</span><span>{colorNames[color]}</span>
            </button>)}
        </div></>}
    </>;
}

export const snowflakeSteps: GamePlugin = {
    id: 'snowflake-steps',
    name: 'Snowflake Steps',
    createRound: (ids) => ({
        id: crypto.randomUUID(), gameId: 'snowflake-steps',
        data: { pattern: Array.from({ length: 5 }, randomColor), players: Object.fromEntries(ids.map((id) => [id, { step: 0, score: 0 }])) }
    }),
    addPlayer: (round, id) => {
        const data = dataFor(round);
        return Object.hasOwn(data.players, id) ? round : { ...round, data: { ...data, players: { ...data.players, [id]: { step: 0, score: 0 } } } };
    },
    play: (round, id, action) => {
        const data = dataFor(round);
        const player = Object.hasOwn(data.players, id) ? data.players[id] : undefined;
        if (!player || player.step >= data.pattern.length || typeof action !== 'object' || action === null
            || !('step' in action) || action.step !== player.step || !('color' in action)
            || typeof action.color !== 'string' || !festiveColors.some((color) => color === action.color)) return null;
        const points = action.color === data.pattern[player.step] ? 1 : 0;
        return { round: { ...round, data: { ...data, players: { ...data.players, [id]: { step: player.step + 1, score: player.score + points } } } }, points };
    },
    PlayerView: SnowflakeStepsView
};
