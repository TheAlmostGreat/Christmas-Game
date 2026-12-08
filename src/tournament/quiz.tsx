import type { GamePlugin, PlayerGameProps, Round } from './types';

const questions = [
    { id: 'snow', question: 'What is a snowman traditionally given for a nose?', choices: ['Carrot', 'Potato', 'Apple'], answer: 0 },
    { id: 'tree', question: 'What is often placed at the top of a Christmas tree?', choices: ['A shoe', 'A star', 'A spoon'], answer: 1 },
    { id: 'reindeer', question: 'Which animal is said to pull Santa’s sleigh?', choices: ['Reindeer', 'Penguins', 'Polar bears'], answer: 0 }
];

interface QuizData {
    questionId: string;
    question: string;
    choices: string[];
    answered: string[];
}

function dataFor(round: Round): QuizData {
    const data = round.data;
    if (typeof data !== 'object' || data === null || !('questionId' in data) || typeof data.questionId !== 'string'
        || !('question' in data) || typeof data.question !== 'string' || !('choices' in data) || !Array.isArray(data.choices)
        || !data.choices.every((choice: unknown) => typeof choice === 'string') || !('answered' in data) || !Array.isArray(data.answered)
        || !data.answered.every((id: unknown) => typeof id === 'string')) throw new Error('Invalid quiz state.');
    return { questionId: data.questionId, question: data.question, choices: data.choices, answered: data.answered };
}

function QuizView({ round, playerId, send, preview = false }: PlayerGameProps): React.ReactNode {
    const data = dataFor(round);
    return <><h3>{data.question}</h3><div className="choices">
        {data.answered.includes(playerId) ? <p>{preview ? 'Answer received! Restart to try another question.' : 'Answer received! Waiting for the host.'}</p> :
            data.choices.map((choice, index) => <button key={choice} onClick={() => { send(index); }}>{choice}</button>)}
    </div></>;
}

export const holidayQuiz: GamePlugin = {
    id: 'holiday-quiz',
    name: 'Holiday Quiz',
    createRound: () => {
        const question = questions[Math.floor(Math.random() * questions.length)]!;
        return { id: crypto.randomUUID(), gameId: 'holiday-quiz', data: { questionId: question.id, question: question.question, choices: [...question.choices], answered: [] } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = dataFor(round);
        if (typeof action !== 'number' || !Number.isInteger(action) || action < 0 || action >= data.choices.length || data.answered.includes(playerId)) return null;
        const question = questions.find((item) => item.id === data.questionId);
        if (!question) throw new Error('The active quiz question is not registered.');
        return { round: { ...round, data: { ...data, answered: [...data.answered, playerId] } }, points: action === question.answer ? 1 : 0 };
    },
    PlayerView: QuizView
};
