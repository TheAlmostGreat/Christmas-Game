import { useState } from 'react';
import { JeopardyBoard } from './jeopardy';
import type { JeopardyState } from './jeopardy';
import { parseJeopardyCategory } from './jeopardyImport';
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
                <p>Host only: ★ marks the Christmas off on the board.</p>
                <ul aria-label="Christmas off locations">
                    {state.boards.map((board, index) => {
                        const clueId = state.christmasOffClueIds[index];
                        const selected = board.flatMap((item) => item.clues.map((clue) => ({ category: item.name, clue })))
                            .find((item) => item.clue.id === clueId);
                        return <li key={index}>Round {index + 1}: {selected ? `${selected.category} — ${selected.clue.value}` : 'Unavailable'}</li>;
                    })}
                </ul>
                <CategoryImportEditor state={state} onAction={onAction} />
                <JeopardyBoard state={state} isHost onAction={onAction} />
            </>}
    </section>;
}

function CategoryImportEditor({ state, onAction }: { state: JeopardyState; onAction: (action: unknown) => void }): React.ReactNode {
    const [round, setRound] = useState<1 | 2>(1);
    const [category, setCategory] = useState(0);
    const [text, setText] = useState('');
    const [error, setError] = useState('');
    const selectedCategory = state.boards[round - 1]![category]!;
    const editable = state.round <= round && !selectedCategory.clues.some((clue) => clue.used || clue.id === state.selectedClueId);
    return <details>
        <summary>Paste a Jeopardy category</summary>
        <p>Enter the category name on the first line, followed by five lines of <code>question | answer</code>, from lowest to highest value. Blank lines are ignored. Only unplayed categories can be replaced.</p>
        <form onSubmit={(event) => {
            event.preventDefault();
            try {
                if (!editable) throw new Error('Only an unplayed category can be replaced.');
                parseJeopardyCategory(text);
                onAction({ type: 'import-category', round, category, text });
                setError('');
                setText('');
            } catch (caught) {
                setError(caught instanceof Error ? caught.message : 'Invalid category text.');
            }
        }}>
            <label htmlFor="jeopardy-import-round">Round </label>
            <select id="jeopardy-import-round" value={round} onChange={(event) => { setRound(event.target.value === '2' ? 2 : 1); }}>
                <option value="1">Round 1</option><option value="2">Round 2</option>
            </select>{' '}
            <label htmlFor="jeopardy-import-category">Category </label>
            <select id="jeopardy-import-category" value={category} onChange={(event) => { setCategory(Number(event.target.value)); }}>
                {state.boards[round - 1]!.map((item, index) => <option key={index} value={index}>{index + 1}: {item.name}</option>)}
            </select>
            <p><label htmlFor="jeopardy-import-text">Category text</label></p>
            <textarea id="jeopardy-import-text" rows={8} cols={50} value={text} onChange={(event) => { setText(event.target.value); }}
                placeholder={'Holiday Animals\nWho pulls the sleigh? | Reindeer\nQuestion 2 | Answer 2\nQuestion 3 | Answer 3\nQuestion 4 | Answer 4\nQuestion 5 | Answer 5'} />
            {!editable && <p>This category has already been played or is currently selected.</p>}
            {error && <p role="alert">{error}</p>}
            <p><button type="submit" disabled={!editable}>Replace category</button></p>
        </form>
    </details>;
}
