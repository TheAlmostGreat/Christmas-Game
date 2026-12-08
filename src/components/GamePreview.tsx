import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { store, type RootState } from '@/store/store';
import { games, getGame } from '@/tournament/games';
import { clearPreview, playPreview, PREVIEW_PLAYER_ID, setPreview, startPreview } from '@/tournament/preview';

export default function GamePreview({ onExit }: { onExit: () => void }): React.ReactNode {
    const dispatch = useDispatch();
    const preview = useSelector((state: RootState) => state.preview);
    const [error, setError] = useState('');
    const game = preview.round ? getGame(preview.round.gameId) : null;
    const PlayerView = game?.PlayerView;

    function start(gameId: string): void {
        try {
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
        <h2>{game ? game.name : 'Try a game'}</h2>
        <p>Play on this device without a lobby. Test scores are temporary and do not affect tournament scores.</p>
        {error && <div className="notice error" role="alert">{error}</div>}
        {!game ? (
            <div className="game-actions">
                {games.map((item) => <button key={item.id} onClick={() => { start(item.id); }}>{item.name}</button>)}
                {games.length === 0 && <p>No games are registered yet.</p>}
            </div>
        ) : preview.round && PlayerView && <>
            <p aria-live="polite"><strong>Test score: {preview.score}</strong></p>
            <PlayerView round={preview.round} playerId={PREVIEW_PLAYER_ID} send={send} preview />
            <div className="game-actions preview-actions">
                <button className="secondary" onClick={() => { start(game.id); }}>Restart game</button>
                <button className="secondary" onClick={() => { dispatch(clearPreview()); }}>Choose another game</button>
            </div>
        </>}
        <div className="preview-actions"><button className="secondary" onClick={exit}>Back to home</button></div>
    </section>;
}
