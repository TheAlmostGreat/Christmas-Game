import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { store, type RootState } from '@/store/store';
import { games, getGame } from '@/tournament/games';
import { clearPreview, playPreview, PREVIEW_BOT_IDS, PREVIEW_PLAYER_ID, setPreview, startPreview, tickPreview } from '@/tournament/preview';
import GamePoster from './GamePoster';
import HolidayRoomsPreview from './HolidayRoomsPreview';

export default function GamePreview({ onExit }: { onExit: () => void }): React.ReactNode {
    const dispatch = useDispatch();
    const preview = useSelector((state: RootState) => state.preview);
    const [error, setError] = useState('');
    const [roomsOpen, setRoomsOpen] = useState(false);
    const game = preview.round ? getGame(preview.round.gameId) : null;
    const PlayerView = game?.PlayerView;
    useEffect(() => {
        if (!game?.tick) return;
        const timer = window.setInterval(() => {
            try {
                const current = store.getState().preview;
                const next = tickPreview(current, Date.now());
                if (next !== current) dispatch(setPreview(next));
            } catch (caught) {
                clearInterval(timer);
                setError(caught instanceof Error ? caught.message : 'The game clock stopped.');
            }
        }, 100);
        return () => { clearInterval(timer); };
    }, [dispatch, game]);
    const previewPlayers = [
        { id: PREVIEW_PLAYER_ID, name: 'You', avatarId: null, connected: true, score: preview.score },
        ...PREVIEW_BOT_IDS.map((id, index) => ({ id, name: `Computer ${index + 1}`, avatarId: null, connected: true, score: 0 }))
    ];

    function start(gameId: string): void {
        try {
            if (gameId === 'holiday-rooms') {
                setRoomsOpen(true);
                setError('');
                return;
            }
            dispatch(setPreview(startPreview(gameId)));
            setError('');
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : 'Could not start this game.');
        }
    }

    function send(action: unknown): void {
        try {
            dispatch(setPreview(playPreview(store.getState().preview, action)));
            setError('');
        } catch (caught) {
            setError(caught instanceof Error ? caught.message : 'Could not apply that move.');
        }
    }

    function exit(): void {
        dispatch(clearPreview());
        onExit();
    }

    return <section className="card">
        <span className="badge green">LOCAL TEST MODE</span>
        <h2>{roomsOpen ? 'Christmas Kaboom' : game ? game.name : 'Try a game'}</h2>
        <p>Play on this device without a lobby. Test scores are temporary and do not affect tournament scores.</p>
        {(game?.playerCount ?? game?.previewPlayerCount) && <p>Computer players fill the other seats for this local test.</p>}
        {error && <div className="notice error" role="alert">{error}</div>}
        {roomsOpen ? <HolidayRoomsPreview onExit={() => { setRoomsOpen(false); }} /> : !game ? (
            <div className="game-poster-grid">
                {games.filter((item) => !item.manualOnly || item.id === 'holiday-rooms').map((item) => <button className="game-poster-button" key={item.id} onClick={() => { start(item.id); }}>
                    <GamePoster gameId={item.id} name={item.name} mode={item.id === 'holiday-rooms' ? 'Local players' : item.mode ?? 'Free-for-all'} />
                </button>)}
                {games.length === 0 && <p>No games are registered yet.</p>}
            </div>
        ) : preview.round && PlayerView && <>
            <p><strong>{game.mode ?? 'Free-for-all'}</strong></p>
            <p aria-live="polite"><strong>Test score: {preview.score}</strong></p>
            <PlayerView key={preview.round.id} round={game.playerRound?.(preview.round, PREVIEW_PLAYER_ID) ?? preview.round} playerId={PREVIEW_PLAYER_ID} players={previewPlayers} send={send} preview />
            <div className="game-actions preview-actions">
                <button className="secondary" onClick={() => { start(game.id); }}>Restart game</button>
                <button className="secondary" onClick={() => { dispatch(clearPreview()); }}>Choose another game</button>
            </div>
        </>}
        <div className="preview-actions"><button className="secondary" onClick={exit}>Back to home</button></div>
    </section>;
}
