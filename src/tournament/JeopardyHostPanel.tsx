import { JeopardyBoard } from './jeopardy';
import type { JeopardyState } from './jeopardy';
import type { Player } from './types';

export function HostRecallControl({ onRecall, roundActive }: {
    onRecall: () => void;
    roundActive: boolean;
}): React.ReactNode {
    if (!roundActive) return null;

    return <section aria-label="Active minigame controls">
        <p>A minigame is in progress. End it early to recall everyone without awarding points.</p>
        <button type="button" onClick={onRecall}>End minigame and recall everyone without points</button>
    </section>;
}

export function JeopardyHostPanel({ state, players, onAction, onRecall, roundActive }: {
    state: JeopardyState;
    players: readonly Player[];
    onAction: (action: unknown) => void;
    onRecall: () => void;
    roundActive: boolean;
}): React.ReactNode {
    return <section aria-label="Jeopardy host controls">
        <h2>Jeopardy host controls</h2>
        <h3>Team scores</h3>
        <ul>
            {state.teams.map((team) => {
                const members = players.filter((player) => player.teamId === team.id);
                return <li key={team.id}>
                    <strong>{team.name}</strong>: {team.score} points
                    {' '}({members.length ? members.map((player) => player.name).join(', ') : 'No players'})
                </li>;
            })}
        </ul>
        {roundActive
            ? <HostRecallControl onRecall={onRecall} roundActive />
            : <>
                <p>Select a category and question on the board. Reveal the answer, then award or deduct points for a team before closing the question.</p>
                <JeopardyBoard state={state} isHost onAction={onAction} />
            </>}
    </section>;
}
