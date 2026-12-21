import { useState } from 'react';
import type { JeopardyTeam } from './jeopardy';

export function TeamScoreOverride({ team, onAction }: {
    team: JeopardyTeam;
    onAction: (action: unknown) => void;
}): React.ReactNode {
    const [value, setValue] = useState(String(team.score));
    const [error, setError] = useState('');
    return <form className="jeopardy-editor" onSubmit={(event) => {
        event.preventDefault();
        const score = Number(value);
        if (!value.trim() || !Number.isSafeInteger(score)) {
            setError('Enter a whole-number score within the supported range.');
            return;
        }
        onAction({ type: 'override-team-score', teamId: team.id, score });
        setError('');
    }}>
        <label>Score override for {team.name}
            <input type="text" inputMode="numeric" value={value} onChange={(event) => { setValue(event.target.value); }} required />
        </label>
        <button type="submit">Set score</button>
        {error && <p role="alert">{error}</p>}
    </form>;
}

export function ClueTextEditor({ question, answer, onSave }: {
    question: string;
    answer: string;
    onSave: (question: string, answer: string) => void;
}): React.ReactNode {
    const [questionText, setQuestionText] = useState(question);
    const [answerText, setAnswerText] = useState(answer);
    const [error, setError] = useState('');
    return <form className="jeopardy-editor" onSubmit={(event) => {
        event.preventDefault();
        if (!questionText.trim() || !answerText.trim()) {
            setError('Enter both a question and an answer.');
            return;
        }
        onSave(questionText.trim(), answerText.trim());
        setError('');
    }}>
        <label>Question text<textarea value={questionText} maxLength={400} rows={3} required
            onChange={(event) => { setQuestionText(event.target.value); }} /></label>
        <label>Answer text<textarea value={answerText} maxLength={200} rows={2} required
            onChange={(event) => { setAnswerText(event.target.value); }} /></label>
        <button type="submit">Save question and answer</button>
        {error && <p role="alert">{error}</p>}
    </form>;
}
