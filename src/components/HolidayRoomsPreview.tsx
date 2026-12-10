import { useState } from 'react';
import { holidayRooms, holidayRoomsAdmin, HolidayRoomsHost } from '@/tournament/holidayRooms';
import { applyPlacements } from '@/tournament/scoring';
import type { Player, Round } from '@/tournament/types';
import { withGameEnvironment } from '@/tournament/GameEnvironment';

const RoomsEnvironmentView = withGameEnvironment(holidayRooms.PlayerView);

function makePlayers(count: number): Player[] {
    return Array.from({ length: count }, (_, index) => ({
        id: `local-room-player-${index + 1}`, name: `Player ${index + 1}`, score: 0, connected: true, avatarId: null
    }));
}

export default function HolidayRoomsPreview({ onExit }: { onExit: () => void }): React.ReactNode {
    const [count, setCount] = useState(6);
    const [players, setPlayers] = useState<Player[]>(() => makePlayers(6));
    const [round, setRound] = useState<Round>(() => holidayRooms.createRound(makePlayers(6).map((player) => player.id)));
    const [perspective, setPerspective] = useState('host');
    const [error, setError] = useState('');

    function restart(): void {
        if (!Number.isInteger(count) || count < 6 || count > 24) {
            setError('Choose between 6 and 24 local players.');
            return;
        }
        const nextPlayers = makePlayers(count);
        setPlayers(nextPlayers);
        setRound(holidayRooms.createRound(nextPlayers.map((player) => player.id)));
        setPerspective('host');
        setError('');
    }

    function hostAction(action: unknown): void {
        try {
            const result = holidayRoomsAdmin(round, action);
            if (result.placements) setPlayers(applyPlacements(players, result.placements));
            setRound(result.round);
            setError('');
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : 'Could not apply the host action.');
        }
    }

    function playerAction(action: unknown): void {
        try {
            const result = holidayRooms.play(round, perspective, action);
            if (!result) throw new Error('That action is not available now.');
            if (result.placements) setPlayers(applyPlacements(players, result.placements));
            setRound(result.round);
            setError('');
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : 'Could not apply the player action.');
        }
    }

    return <>
        <p>Switch between the host and local players to play every part on this device. Roles are visible when you switch players; scores are temporary.</p>
        <div className="game-actions">
            <label htmlFor="rooms-preview-count">Local players (6–24) <input id="rooms-preview-count" type="number" min="6" max="24" value={count} onChange={(event) => { setCount(Number(event.target.value)); }} /></label>
            <button className="secondary" onClick={restart}>Restart with players</button>
        </div>
        <p><label htmlFor="rooms-preview-perspective">Viewing as </label>
            <select id="rooms-preview-perspective" value={perspective} onChange={(event) => { setPerspective(event.target.value); setError(''); }}>
                <option value="host">Host</option>
                {players.map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
            </select>
        </p>
        {error && <div className="notice error" role="alert">{error}</div>}
        {perspective === 'host'
            ? <HolidayRoomsHost key={round.id} round={round} players={players} send={hostAction} />
            : <RoomsEnvironmentView key={`${round.id}:${perspective}`} round={holidayRooms.playerRound!(round, perspective)} playerId={perspective} players={players} send={playerAction} preview />}
        <h3>Temporary scores</h3>
        <p>{players.map((player) => `${player.name}: ${player.score}`).join(' · ')}</p>
        <div className="preview-actions"><button className="secondary" onClick={onExit}>Choose another game</button></div>
    </>;
}
