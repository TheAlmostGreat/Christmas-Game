import { useState } from 'react';
import { JeopardyBoard } from './jeopardy';
import type { JeopardyState } from './jeopardy';
import { parseJeopardyCategory } from './jeopardyImport';
import type { Player } from './types';
import { ClueTextEditor, TeamScoreOverride } from './JeopardyEditors';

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
                    <TeamScoreOverride key={`${team.id}:${team.score}`} team={team} onAction={onAction} />
                </li>;
            })}
        </ul>
        {roundActive
            ? <HostRecallControl onRecall={onRecall} roundActive />
            : <>
                <p>Select a category and question on the board. Reveal the answer, then award or deduct points for a team before closing the question.</p>
                <p>Host only: ★ marks each Christmas off on the board. The default is four per round.</p>
                {([1, 2] as const).map((round) => <ChristmasOffCount key={`${round}:${state.christmasOffClueIds.join(',')}`}
                    state={state} round={round} onAction={onAction} />)}
                <ul aria-label="Christmas off locations">
                    {state.boards.flatMap((board, index) => board.flatMap((category) => category.clues
                        .filter((clue) => state.christmasOffClueIds.includes(clue.id))
                        .map((clue) => <li key={clue.id}>Round {index + 1}: {category.name} — {clue.value}{clue.used ? ' (played)' : ''}</li>)))}
                </ul>
                <CategoryImportEditor state={state} onAction={onAction} />
                <JeopardyBoard state={state} isHost onAction={onAction} />
            </>}
    </section>;
}

function ChristmasOffCount({ state, round, onAction }: {
    state: JeopardyState;
    round: 1 | 2;
    onAction: (action: unknown) => void;
}): React.ReactNode {
    const clues = state.boards[round - 1]!.flatMap((category) => category.clues);
    const played = clues.filter((clue) => clue.used && state.christmasOffClueIds.includes(clue.id)).length;
    const maximum = played + clues.filter((clue) => !clue.used).length;
    const [count, setCount] = useState(String(clues.filter((clue) => state.christmasOffClueIds.includes(clue.id)).length));
    const [error, setError] = useState('');
    const disabled = state.round > round || (state.round === round && state.selectedClueId !== null);
    return <form className="jeopardy-editor" onSubmit={(event) => {
        event.preventDefault();
        const value = Number(count);
        if (!count.trim() || !Number.isInteger(value) || value < played || value > maximum) {
            setError(`Enter a whole number from ${played} to ${maximum}.`);
            return;
        }
        onAction({ type: 'set-christmas-off-count', round, count: value });
        setError('');
    }}>
        <label>Christmas offs in round {round}
            <input type="number" value={count} min={played} max={maximum} step="1" disabled={disabled} required
                onChange={(event) => { setCount(event.target.value); }} />
        </label>
        <button type="submit" disabled={disabled}>Set round {round} Christmas offs</button>
        <span>{played} played; change the total between questions.</span>
        {error && <p role="alert">{error}</p>}
    </form>;
}

function CategoryImportEditor({ state, onAction }: { state: JeopardyState; onAction: (action: unknown) => void }): React.ReactNode {
    const [round, setRound] = useState<1 | 2>(1);
    const [category, setCategory] = useState(0);
    const [text, setText] = useState('');
    const [clueIndex, setClueIndex] = useState(0);
    const [error, setError] = useState('');
    const selectedCategory = state.boards[round - 1]![category]!;
    const editable = state.round <= round && !selectedCategory.clues.some((clue) => clue.used || clue.id === state.selectedClueId);
    const clue = selectedCategory.clues[clueIndex]!;
    return <section className="jeopardy-content-editor" aria-label="Edit Jeopardy board">
        <h3>Paste a Jeopardy category</h3>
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
        <h3>Edit category, question and answer</h3>
        <p>These fields edit the selected category and question above, including imported or previously played questions. Text changes do not change scores or replay a question.</p>
        <CategoryNameEditor key={`${round}:${category}:${selectedCategory.name}`} name={selectedCategory.name}
            onSave={(name) => { onAction({ type: 'edit-category', round, category, name }); }} />
        <label htmlFor="jeopardy-edit-clue">Question to edit </label>
        <select id="jeopardy-edit-clue" value={clueIndex} onChange={(event) => { setClueIndex(Number(event.target.value)); }}>
            {selectedCategory.clues.map((item, index) => <option key={item.id} value={index}>{item.value}{item.used ? ' (played)' : ''}</option>)}
        </select>
        <ClueTextEditor key={JSON.stringify([clue.id, clue.question, clue.answer])} question={clue.question} answer={clue.answer}
            onSave={(question, answer) => { onAction({ type: 'edit-clue', clueId: clue.id, question, answer }); }} />
        <h3>Edit Final Jeopardy</h3>
        <ClueTextEditor key={JSON.stringify(['final', state.final.question, state.final.answer])} question={state.final.question} answer={state.final.answer}
            onSave={(question, answer) => { onAction({ type: 'edit-clue', clueId: 'final', question, answer }); }} />
    </section>;
}

function CategoryNameEditor({ name, onSave }: { name: string; onSave: (name: string) => void }): React.ReactNode {
    const [value, setValue] = useState(name);
    const [error, setError] = useState('');
    return <form className="jeopardy-editor" onSubmit={(event) => {
        event.preventDefault();
        if (!value.trim()) {
            setError('Enter a category name.');
            return;
        }
        onSave(value.trim());
        setError('');
    }}>
        <label>Category name<input value={value} maxLength={80} required onChange={(event) => { setValue(event.target.value); }} /></label>
        <button type="submit">Save category name</button>
        {error && <p role="alert">{error}</p>}
    </form>;
}
