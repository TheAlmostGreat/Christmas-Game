import { useState } from 'react';
import type { GamePlugin, Player } from './types';

export interface ChristmasOffState {
    clueId: string;
    chooserId: string | null;
    participantIds: string[];
    gameId: string | null;
    phase: 'announcement' | 'playing' | 'complete';
}

const excludedGames = new Set(['holiday-rooms', 'secret-santa', 'chameleon']);

export function pickChristmasOffClue(clueIds: readonly string[], random: () => number = Math.random): string {
    if (!clueIds.length) throw new Error('A Christmas off needs at least one clue.');
    const value = random();
    if (!Number.isFinite(value) || value < 0 || value >= 1) throw new Error('Random value must be in [0, 1).');
    return clueIds[Math.floor(value * clueIds.length)]!;
}

export function pickChristmasOffClues(clueIds: readonly string[], count: number, random: () => number = Math.random): string[] {
    const remaining = [...new Set(clueIds)];
    if (!Number.isInteger(count) || count < 0 || count > remaining.length) throw new Error('Choose a Christmas off count within the available clues.');
    const selected: string[] = [];
    while (selected.length < count) {
        const id = pickChristmasOffClue(remaining, random);
        selected.push(id);
        remaining.splice(remaining.indexOf(id), 1);
    }
    return selected;
}

export function createChristmasOff(clueId: string): ChristmasOffState {
    return { clueId, chooserId: null, participantIds: [], gameId: null, phase: 'announcement' };
}

export function configureChristmasOff(
    state: ChristmasOffState,
    players: readonly Player[],
    chooserId: string,
    otherIds: readonly string[],
    gameId: string,
    games: readonly GamePlugin[]
): ChristmasOffState {
    if (state.phase !== 'announcement') throw new Error('Christmas off has already started.');
    const participantIds = [chooserId, ...otherIds];
    if (otherIds.length > 7 || new Set(participantIds).size !== participantIds.length
        || participantIds.some((id) => !id || !players.some((player) => player.id === id && player.connected))) {
        throw new Error('Choose a connected chooser and up to seven unique connected players.');
    }
    if (!games.some((game) => game.id === gameId && !excludedGames.has(game.id))) {
        throw new Error('Choose an eligible mini-game.');
    }
    return { ...state, chooserId, participantIds, gameId, phase: 'playing' };
}

export function ChristmasOffPanel({ state, players, games, isHost, onStart, onComplete, onCancel }: {
    state: ChristmasOffState;
    players: readonly Player[];
    games: readonly GamePlugin[];
    isHost: boolean;
    onStart: (chooserId: string, otherIds: string[], gameId: string) => void;
    onComplete: () => void;
    onCancel: () => void;
}): React.ReactNode {
    const [chooserId, setChooserId] = useState('');
    const [otherIds, setOtherIds] = useState<string[]>([]);
    const [gameId, setGameId] = useState('');
    const connected = players.filter((player) => player.connected);
    const eligibleGames = games.filter((game) => !excludedGames.has(game.id));
    const valid = connected.some((player) => player.id === chooserId)
        && otherIds.length <= 7 && !otherIds.includes(chooserId)
        && new Set(otherIds).size === otherIds.length
        && otherIds.every((id) => connected.some((player) => player.id === id))
        && eligibleGames.some((game) => game.id === gameId);
    const playerName = (id: string): string => players.find((player) => player.id === id)?.name ?? id;

    return <section aria-label="Christmas off" aria-live="polite">
        <h2>Christmas off!</h2>
        <p>Daily double! The chooser and up to seven other players will play a mini-game verbally in your external meeting. No video is built in.</p>
        {state.phase === 'announcement' && (isHost ? <>
            <label htmlFor="christmas-off-chooser">Question chooser </label>
            <select id="christmas-off-chooser" value={chooserId} onChange={(event) => {
                const id = event.target.value;
                setChooserId(id);
                setOtherIds((current) => current.filter((otherId) => otherId !== id));
            }}>
                <option value="">Select chooser</option>
                {connected.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
            </select>
            <fieldset>
                <legend>Other players (up to 7)</legend>
                {players.filter((player) => player.id !== chooserId && (player.connected || otherIds.includes(player.id))).map((player) => <label key={player.id}>
                    <input type="checkbox" checked={otherIds.includes(player.id)}
                        disabled={!otherIds.includes(player.id) && otherIds.length >= 7}
                        onChange={(event) => {
                            const checked = event.target.checked;
                            setOtherIds((current) => checked
                                ? [...current.filter((id) => id !== player.id), player.id] : current.filter((id) => id !== player.id));
                        }} />
                    {player.name}{!player.connected && ' (disconnected)'}
                </label>)}
            </fieldset>
            <label htmlFor="christmas-off-game">Mini-game </label>
            <select id="christmas-off-game" value={gameId} onChange={(event) => { setGameId(event.target.value); }}>
                <option value="">Select mini-game</option>
                {eligibleGames.map((game) => <option key={game.id} value={game.id}>{game.name}</option>)}
            </select>
            <button type="button" disabled={!valid} onClick={() => { onStart(chooserId, otherIds, gameId); }}>Start Christmas off</button>
        </> : <p>Waiting for the host to choose the players and mini-game.</p>)}
        {state.phase !== 'announcement' && <>
            <p>Chooser: {state.chooserId ? playerName(state.chooserId) : 'Unknown'}</p>
            <p>Players: {state.participantIds.map(playerName).join(', ')}</p>
            <p>Mini-game: {games.find((game) => game.id === state.gameId)?.name ?? state.gameId}</p>
            {state.phase === 'playing' ? <>
                <p>Play verbally in your external meeting. The host can record the result on the board.</p>
                {isHost && <button type="button" onClick={onComplete}>Finish and return to board</button>}
            </> : <p>Christmas off complete.</p>}
        </>}
        {isHost && state.phase !== 'complete' && <button type="button" className="secondary" onClick={onCancel}>Cancel Christmas off without points</button>}
    </section>;
}
