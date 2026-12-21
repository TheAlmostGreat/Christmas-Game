import { useState, type ReactNode } from 'react';
import { createChristmasOff, pickChristmasOffClues, type ChristmasOffState } from './christmasOff';
import { parseJeopardyBoard, parseJeopardyCategory } from './jeopardyImport';
import { ClueTextEditor, TeamScoreOverride } from './JeopardyEditors';
import type { Player } from './types';
import '../styles/jeopardy.css';

export type JeopardyTeamId = 'red' | 'blue' | 'green' | 'orange';
export interface JeopardyTeam { id: JeopardyTeamId; name: string; score: number }
export interface JeopardyClue {
    id: string;
    value: number;
    question: string;
    answer: string;
    used: boolean;
    answerRevealed: boolean;
}
export interface JeopardyCategory { name: string; clues: JeopardyClue[] }
export interface JeopardySubmission {
    playerId: string;
    teamId: JeopardyTeamId;
    answer: string;
    wager: number;
    review: { teamId: JeopardyTeamId; correct: boolean } | null;
}
export interface JeopardyState {
    teams: JeopardyTeam[];
    round: 1 | 2 | 3;
    boards: [JeopardyCategory[], JeopardyCategory[]];
    selectedClueId: string | null;
    revealed: boolean;
    wrongTeamIds: JeopardyTeamId[];
    correctTeamId: JeopardyTeamId | null;
    christmasOffClueIds: string[];
    christmasOff: ChristmasOffState | null;
    playerTeams: Record<string, JeopardyTeamId>;
    final: {
        category: string;
        question: string;
        answer: string;
        phase: 'wager' | 'collect' | 'review' | 'complete';
        wagers: { teamId: JeopardyTeamId; wager: number }[];
        submissions: JeopardySubmission[];
    };
}

type Question = [string, string];
type Category = [string, Question[]];
const questions: [Category[], Category[]] = [
    [
        ['Santa’s Workshop', [
            ['What animals pull Santa’s sleigh?', 'Reindeer'],
            ['What do children traditionally hang by the fireplace for Santa to fill?', 'Stockings'],
            ['What do Santa’s helpers make in his workshop?', 'Toys'],
            ['What snack is commonly left out for Santa in the United States?', 'Cookies and milk'],
            ['What is the name of the reindeer with the glowing red nose?', 'Rudolph']
        ]],
        ['Christmas Songs', [
            ['In “Jingle Bells,” what kind of sleigh is mentioned?', 'A one-horse open sleigh'],
            ['In “The Twelve Days of Christmas,” what is given on the first day?', 'A partridge in a pear tree'],
            ['Which song begins “You better watch out, you better not cry”?', 'Santa Claus Is Coming to Town'],
            ['What kind of Christmas is Elvis dreaming of in his famous song?', 'A blue Christmas'],
            ['In “Frosty the Snowman,” what made Frosty come to life?', 'An old silk hat']
        ]],
        ['Festive Food', [
            ['What striped peppermint candy is shaped like a hook?', 'A candy cane'],
            ['What creamy holiday drink is traditionally made with eggs and milk?', 'Eggnog'],
            ['What spice gives gingerbread its name?', 'Ginger'],
            ['What mint is commonly used to flavor candy canes?', 'Peppermint'],
            ['What dried fruit is traditionally found in a Christmas pudding?', 'Raisins']
        ]],
        ['Holiday Films', [
            ['In “Home Alone,” what is the first name of the boy left behind?', 'Kevin'],
            ['What green character tries to steal Christmas from Whoville?', 'The Grinch'],
            ['In “Elf,” what is the name of the human raised by elves?', 'Buddy'],
            ['What is the name of the train in the animated film about a trip to the North Pole?', 'The Polar Express'],
            ['In “The Nightmare Before Christmas,” who is the Pumpkin King?', 'Jack Skellington']
        ]],
        ['Winter Weather', [
            ['What frozen flakes fall from clouds in winter?', 'Snowflakes'],
            ['How many sides does a typical snowflake have?', 'Six'],
            ['What frozen decoration hangs from a roof edge?', 'An icicle'],
            ['What is the freezing point of water in Celsius?', 'Zero degrees'],
            ['What do we call a severe snowstorm with strong winds?', 'A blizzard']
        ]],
        ['Deck the Halls', [
            ['What evergreen plant is traditionally hung overhead for a kiss?', 'Mistletoe'],
            ['What circular decoration is often hung on a front door?', 'A wreath'],
            ['What shiny strands are draped over a Christmas tree?', 'Tinsel'],
            ['What red-flowered plant is popular at Christmas?', 'Poinsettia'],
            ['What calendar counts down the days until Christmas?', 'An Advent calendar']
        ]]
    ],
    [
        ['Christmas Around the World', [
            ['In Mexico, what celebration reenacts Mary and Joseph’s search for lodging?', 'Las Posadas'],
            ['In Italy, what gift-bringing figure visits children on Epiphany Eve?', 'La Befana'],
            ['What is the French name for a Christmas yule log cake?', 'Bûche de Noël'],
            ['In Sweden, what straw animal is a traditional Christmas decoration?', 'A goat'],
            ['In the Philippines, what star-shaped Christmas lantern is popular?', 'A parol']
        ]],
        ['A Christmas Carol', [
            ['Who wrote “A Christmas Carol”?', 'Charles Dickens'],
            ['What is Scrooge’s first name?', 'Ebenezer'],
            ['What is the first name of Scrooge’s employee Mr. Cratchit?', 'Bob'],
            ['Which deceased business partner visits Scrooge as a ghost?', 'Jacob Marley'],
            ['What is the nickname of Bob Cratchit’s youngest son?', 'Tiny Tim']
        ]],
        ['Reindeer Games', [
            ['Which reindeer’s name is also a word for a romantic matchmaker?', 'Cupid'],
            ['Which reindeer shares its name with a celestial streak of light?', 'Comet'],
            ['Which reindeer’s name is the German word for thunder?', 'Donner'],
            ['What is a reindeer called in North America?', 'Caribou'],
            ['Which sex of reindeer can grow antlers?', 'Both males and females']
        ]],
        ['Holiday History', [
            ['On what date is Christmas Day celebrated?', 'December 25'],
            ['What saint inspired the figure of Santa Claus?', 'Saint Nicholas'],
            ['What Christian season leads up to Christmas?', 'Advent'],
            ['What is the day after Christmas called in the United Kingdom?', 'Boxing Day'],
            ['What Christian feast on January 6 commemorates the visit of the Magi in Western tradition?', 'Epiphany']
        ]],
        ['More Christmas Songs', [
            ['Which singer recorded “White Christmas” for the film “Holiday Inn”?', 'Bing Crosby'],
            ['What plant is mentioned in “Deck the Halls”?', 'Holly'],
            ['In “Rudolph the Red-Nosed Reindeer,” what did the other reindeer not let Rudolph join?', 'Reindeer games'],
            ['What is roasting on an open fire in “The Christmas Song”?', 'Chestnuts'],
            ['Who wrote the ballet “The Nutcracker”?', 'Pyotr Ilyich Tchaikovsky']
        ]],
        ['Winter Wonders', [
            ['What is the shortest day of the year in the Northern Hemisphere called?', 'The winter solstice'],
            ['What animal is the largest member of the deer family?', 'The moose'],
            ['What layer of the atmosphere produces most weather?', 'The troposphere'],
            ['What is the name for water vapor turning directly into ice crystals?', 'Deposition'],
            ['What imaginary line circles Earth at approximately 66.5 degrees north?', 'The Arctic Circle']
        ]]
    ]
];

const teamIds: JeopardyTeamId[] = ['red', 'blue', 'green', 'orange'];
const names = ['Jingle Bells', 'Snowy Owls', 'Merry Elves', 'Candy Canes', 'Frosty Friends', 'Sleigh Bells', 'Gingerbread Crew', 'North Stars'];

export function createJeopardy(): JeopardyState {
    const shuffled = [...names];
    for (let i = shuffled.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
    }
    const boards = questions.map((categories, round) => categories.map(([name, clues], category) => ({
        name,
        clues: clues.map(([question, answer], row) => ({
            id: `${round + 1}-${category + 1}-${row + 1}`, value: (round + 1) * (row + 1) * 100, question, answer, used: false, answerRevealed: false
        }))
    }))) as [JeopardyCategory[], JeopardyCategory[]];
    return {
        teams: teamIds.map((id, i) => ({ id, name: shuffled[i]!, score: 0 })),
        round: 1, boards, selectedClueId: null, revealed: false, wrongTeamIds: [], correctTeamId: null,
        christmasOffClueIds: boards.flatMap((board) => pickChristmasOffClues(board.flatMap((category) => category.clues.map((clue) => clue.id)), 4)),
        christmasOff: null, playerTeams: {},
        final: {
            category: 'Final Jeopardy', question: 'What name is given to the twelve-day Christmas season beginning on Christmas Day?',
            answer: 'Christmastide', phase: 'wager', wagers: [], submissions: []
        }
    };
}

function record(action: unknown): action is Record<string, unknown> {
    return typeof action === 'object' && action !== null && !Array.isArray(action);
}
function selected(state: JeopardyState): JeopardyClue | undefined {
    if (state.round === 3) return undefined;
    return state.boards[state.round - 1]!.flatMap((category) => category.clues).find((clue) => clue.id === state.selectedClueId);
}
function teamId(value: unknown): value is JeopardyTeamId {
    return typeof value === 'string' && teamIds.some((id) => id === value);
}

export function jeopardyAdmin(state: JeopardyState, action: unknown): JeopardyState {
    if (!record(action)) return state;
    if (action['type'] === 'import-board') {
        if (typeof action['text'] !== 'string') throw new Error('Enter the complete board text.');
        if (state.selectedClueId || state.final.phase !== 'wager') throw new Error('Import the board between questions, before the final question begins.');
        const imported = parseJeopardyBoard(action['text']);
        const update = (board: JeopardyCategory[], offset: number): JeopardyCategory[] => board.map((category, index) => ({
            ...category, name: imported.categories[offset + index]!.name,
            clues: category.clues.map((clue, clueIndex) => ({ ...clue, ...imported.categories[offset + index]!.clues[clueIndex]! }))
        }));
        return { ...state, boards: [update(state.boards[0], 0), update(state.boards[1], 6)], final: { ...state.final, ...imported.final } };
    }
    if (action['type'] === 'shuffle-christmas-offs') {
        const round = action['round'];
        if ((round !== 1 && round !== 2) || state.round > round || (state.round === round && state.selectedClueId)) {
            throw new Error('Shuffle Christmas offs between questions on the current or next board.');
        }
        const clues = state.boards[round - 1]!.flatMap((category) => category.clues);
        const boardIds = new Set(clues.map((clue) => clue.id));
        const played = clues.filter((clue) => clue.used && state.christmasOffClueIds.includes(clue.id)).map((clue) => clue.id);
        const current = clues.filter((clue) => !clue.used && state.christmasOffClueIds.includes(clue.id)).map((clue) => clue.id);
        const alternatives = clues.filter((clue) => !clue.used && !state.christmasOffClueIds.includes(clue.id)).map((clue) => clue.id);
        const moved = pickChristmasOffClues(alternatives, Math.min(current.length, alternatives.length));
        const retained = pickChristmasOffClues(current, current.length - moved.length);
        return { ...state, christmasOffClueIds: [...state.christmasOffClueIds.filter((id) => !boardIds.has(id)), ...played, ...moved, ...retained] };
    }
    if (action['type'] === 'restore-clue' && state.round !== 3 && !state.selectedClueId && typeof action['clueId'] === 'string') {
        const board = state.boards[state.round - 1]!;
        if (!board.some((category) => category.clues.some((clue) => clue.id === action['clueId'] && clue.used))) return state;
        const restored = board.map((category) => ({ ...category, clues: category.clues.map((clue) =>
            clue.id === action['clueId'] ? { ...clue, used: false, answerRevealed: false } : clue) }));
        return { ...state, boards: state.round === 1 ? [restored, state.boards[1]] : [state.boards[0], restored] };
    }
    if (action['type'] === 'set-christmas-off-count') {
        const round = action['round'], count = action['count'];
        if ((round !== 1 && round !== 2) || typeof count !== 'number' || !Number.isInteger(count)) throw new Error('Choose a round and a whole-number Christmas off count.');
        if (state.round > round || (state.round === round && state.selectedClueId)) throw new Error('Change Christmas offs between questions on the current or next board.');
        const clues = state.boards[round - 1]!.flatMap((category) => category.clues);
        const played = clues.filter((clue) => clue.used && state.christmasOffClueIds.includes(clue.id)).map((clue) => clue.id);
        const available = clues.filter((clue) => !clue.used).map((clue) => clue.id);
        if (count < played.length || count > played.length + available.length) throw new Error(`Choose between ${played.length} and ${played.length + available.length} Christmas offs; played events cannot be removed.`);
        const retained = state.christmasOffClueIds.filter((id) => available.includes(id)).slice(0, count - played.length);
        const added = pickChristmasOffClues(available.filter((id) => !retained.includes(id)), count - played.length - retained.length);
        const boardIds = new Set(clues.map((clue) => clue.id));
        return { ...state, christmasOffClueIds: [...state.christmasOffClueIds.filter((id) => !boardIds.has(id)), ...played, ...retained, ...added] };
    }
    if (action['type'] === 'override-team-score') {
        const score = action['score'];
        if (!teamId(action['teamId']) || !state.teams.some((team) => team.id === action['teamId'])
            || typeof score !== 'number' || !Number.isSafeInteger(score)) throw new Error('Enter a valid team and whole-number score.');
        return { ...state, teams: state.teams.map((team) => team.id === action['teamId'] ? { ...team, score } : team) };
    }
    if (action['type'] === 'edit-final-category') {
        const name = action['name'];
        if (typeof name !== 'string' || !name.trim() || name.length > 80) throw new Error('Enter a final category name of up to 80 characters.');
        return { ...state, final: { ...state.final, category: name.trim() } };
    }
    if (action['type'] === 'edit-clue') {
        const question = action['question'], answer = action['answer'];
        if (typeof question !== 'string' || !question.trim() || question.length > 400
            || typeof answer !== 'string' || !answer.trim() || answer.length > 200) throw new Error('Enter a question (up to 400 characters) and answer (up to 200 characters).');
        if (action['clueId'] === 'final') return { ...state, final: { ...state.final, question: question.trim(), answer: answer.trim() } };
        if (!state.boards.some((board) => board.some((category) => category.clues.some((clue) => clue.id === action['clueId'])))) throw new Error('Choose a valid question.');
        const editBoard = (board: JeopardyCategory[]): JeopardyCategory[] => board.map((category) => ({
            ...category, clues: category.clues.map((clue) => clue.id === action['clueId'] ? { ...clue, question: question.trim(), answer: answer.trim() } : clue)
        }));
        return { ...state, boards: [editBoard(state.boards[0]), editBoard(state.boards[1])] };
    }
    if (action['type'] === 'edit-category') {
        const round = action['round'], category = action['category'], name = action['name'];
        if ((round !== 1 && round !== 2) || typeof category !== 'number' || !Number.isInteger(category) || category < 0 || category >= 6
            || typeof name !== 'string' || !name.trim() || name.length > 80) throw new Error('Choose a category and enter a name of up to 80 characters.');
        const board = state.boards[round - 1]!.map((item, index) => index === category ? { ...item, name: name.trim() } : item);
        return { ...state, boards: round === 1 ? [board, state.boards[1]] : [state.boards[0], board] };
    }
    if (action['type'] === 'import-category') {
        const round = action['round'], category = action['category'];
        if ((round !== 1 && round !== 2) || typeof category !== 'number' || !Number.isInteger(category)
            || category < 0 || category >= 6 || typeof action['text'] !== 'string') throw new Error('Choose a valid round and category.');
        const board = state.boards[round - 1]!;
        const existing = board[category];
        if (!existing || state.round > round || existing.clues.some((clue) => clue.used)
            || existing.clues.some((clue) => clue.id === state.selectedClueId)) {
            throw new Error('Only an unplayed category can be replaced.');
        }
        const imported = parseJeopardyCategory(action['text']);
        const updated = { ...existing, name: imported.name, clues: existing.clues.map((clue, index) => ({ ...clue, ...imported.clues[index]! })) };
        const boards: JeopardyState['boards'] = state.boards.map((item, index) =>
            index === round - 1 ? item.map((value, position) => position === category ? updated : value) : item) as JeopardyState['boards'];
        return { ...state, boards };
    }
    if (action['type'] === 'set-player-team' && state.round !== 3 && typeof action['playerId'] === 'string'
        && action['playerId'].length > 0 && action['playerId'].length <= 200 && teamId(action['teamId'])) {
        return { ...state, playerTeams: { ...state.playerTeams, [action['playerId']]: action['teamId'] } };
    }
    if (action['type'] === 'christmas-off-configure' && state.christmasOff?.phase === 'announcement') {
        const value = action['value'];
        if (!record(value) || !Array.isArray(value['participantIds'])) return state;
        const participants: unknown[] = value['participantIds'];
        if (value['clueId'] !== state.selectedClueId || value['phase'] !== 'playing'
            || typeof value['chooserId'] !== 'string' || !value['chooserId']
            || typeof value['gameId'] !== 'string' || !value['gameId']
            || participants.length !== state.teams.length * 2
            || !participants.every((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 200)
            || participants[0] !== value['chooserId'] || new Set(participants).size !== participants.length
            || !state.teams.every((team) => participants.filter((id) => state.playerTeams[id] === team.id).length === 2)) return state;
        return { ...state, christmasOff: {
            clueId: state.selectedClueId!, phase: 'playing', chooserId: value['chooserId'],
            gameId: value['gameId'], participantIds: [...participants]
        } };
    }
    if (action['type'] === 'christmas-off-complete' && state.christmasOff?.phase === 'playing') {
        const winnerId = action['winnerId'];
        if (typeof winnerId !== 'string' || !state.christmasOff.participantIds.includes(winnerId)) return state;
        const winnerTeamId = state.playerTeams[winnerId];
        const team = state.teams.find((item) => item.id === winnerTeamId);
        if (!team) return state;
        if (!Number.isSafeInteger(team.score + 100)) throw new Error('Score is outside the supported range.');
        return { ...state, teams: state.teams.map((item) => item.id === winnerTeamId ? { ...item, score: item.score + 100 } : item),
            revealed: false, christmasOff: { ...state.christmasOff, phase: 'complete', winnerId, winnerTeamId } };
    }
    if (action['type'] === 'christmas-off-cancel' && state.christmasOff && state.christmasOff.phase !== 'complete') {
        return jeopardyAdmin({ ...state, christmasOff: { ...state.christmasOff, phase: 'complete' } }, { type: 'close' });
    }
    if (state.christmasOff && state.christmasOff.phase !== 'complete') return state;
    if (action['type'] === 'select' && state.round !== 3 && state.selectedClueId === null && typeof action['clueId'] === 'string') {
        const clue = state.boards[state.round - 1]!.flatMap((category) => category.clues).find((item) => item.id === action['clueId'] && !item.used);
        return clue ? {
            ...state, selectedClueId: clue.id, revealed: false, wrongTeamIds: [], correctTeamId: null,
            christmasOff: state.christmasOffClueIds.includes(clue.id) ? createChristmasOff(clue.id) : null
        } : state;
    }
    if (action['type'] === 'reveal') {
        if (state.round === 3 && state.final.phase === 'collect') return { ...state, final: { ...state.final, phase: 'review' } };
        if (selected(state) && !state.revealed) return { ...state, revealed: true };
    }
    if (action['type'] === 'award' && state.round !== 3 && (state.revealed || state.christmasOff?.phase === 'complete') && selected(state)
        && teamId(action['teamId']) && typeof action['correct'] === 'boolean'
        && (action['correct'] ? !state.correctTeamId : state.correctTeamId !== action['teamId'])
        && !state.wrongTeamIds.includes(action['teamId']) && state.teams.some((team) => team.id === action['teamId'])) {
        const id = action['teamId'];
        const correct = action['correct'];
        const special = state.christmasOff?.phase === 'complete' ? state.christmasOff : null;
        if (special && (!special.winnerTeamId || state.correctTeamId
            || (id !== special.winnerTeamId && !state.wrongTeamIds.includes(special.winnerTeamId)))) return state;
        const amount = special ? (correct ? selected(state)!.value * (id === special.winnerTeamId ? 2 : 1) : 0)
            : selected(state)!.value * (correct ? 1 : -1);
        if (!Number.isSafeInteger(state.teams.find((team) => team.id === id)!.score + amount)) throw new Error('Score is outside the supported range.');
        return {
            ...state, teams: state.teams.map((team) => team.id === id ? { ...team, score: team.score + amount } : team),
            wrongTeamIds: correct ? state.wrongTeamIds : [...state.wrongTeamIds, id],
            correctTeamId: correct ? id : state.correctTeamId
        };
    }
    if (action['type'] === 'close' && selected(state) && state.round !== 3) {
        const id = state.selectedClueId;
        const boards = state.boards.map((board, index) => index === state.round - 1 ? board.map((category) => ({
            ...category, clues: category.clues.map((clue) => clue.id === id ? { ...clue, used: true, answerRevealed: state.revealed } : clue)
        })) : board) as JeopardyState['boards'];
        return { ...state, boards, selectedClueId: null, revealed: false, wrongTeamIds: [], correctTeamId: null, christmasOff: null };
    }
    if (action['type'] === 'set-round' && state.round !== 3 && !state.selectedClueId && (action['round'] === 1 || action['round'] === 2)) {
        return state.round === action['round'] ? state : { ...state, round: action['round'] };
    }
    if (action['type'] === 'next-round' && state.round !== 3 && state.selectedClueId === null) {
        return { ...state, round: state.round === 1 ? 2 : 3 };
    }
    if (action['type'] === 'final-wager' && state.round === 3 && state.final.phase === 'wager'
        && teamId(action['teamId']) && typeof action['wager'] === 'number' && Number.isSafeInteger(action['wager'])
        && action['wager'] >= 0) {
        const team = state.teams.find((item) => item.id === action['teamId']);
        if (!team || action['wager'] > Math.max(0, team.score) || state.final.wagers.some((item) => item.teamId === team.id)) return state;
        return { ...state, final: { ...state.final, wagers: [...state.final.wagers, { teamId: team.id, wager: action['wager'] }] } };
    }
    if (action['type'] === 'final-question' && state.round === 3 && state.final.phase === 'wager'
        && state.teams.every((team) => state.final.wagers.some((item) => item.teamId === team.id))) {
        return { ...state, final: { ...state.final, phase: 'collect' } };
    }
    if (action['type'] === 'final-review' && state.round === 3 && state.final.phase === 'review'
        && typeof action['playerId'] === 'string' && typeof action['correct'] === 'boolean') {
        const submission = state.final.submissions.find((item) => item.playerId === action['playerId']);
        const team = state.teams.find((item) => item.id === submission?.teamId);
        if (!submission || submission.review || !team
            || (action['teamId'] !== undefined && action['teamId'] !== submission.teamId)
            || state.final.submissions.some((item) => item.review?.teamId === team.id)) return state;
        const review = { teamId: team.id, correct: action['correct'] };
        const score = team.score + submission.wager * (review.correct ? 1 : -1);
        if (!Number.isSafeInteger(score)) throw new Error('Score is outside the supported range.');
        return {
            ...state,
            teams: state.teams.map((item) => item.id === team.id ? { ...item, score } : item),
            final: { ...state.final, submissions: state.final.submissions.map((item) => item === submission ? { ...item, review } : item) }
        };
    }
    if (action['type'] === 'final-complete' && state.round === 3 && state.final.phase === 'review') {
        return { ...state, final: { ...state.final, phase: 'complete' } };
    }
    return state;
}

export function jeopardyPlayerAction(state: JeopardyState, playerId: string, action: unknown): JeopardyState {
    if (state.round !== 3 || !playerId || playerId.length > 200 || !record(action)
        || !Object.hasOwn(state.playerTeams, playerId)) return state;
    const id = state.playerTeams[playerId];
    const team = state.teams.find((item) => item.id === id);
    if (!team) return state;
    const wager = state.final.wagers.find((item) => item.teamId === id);
    if (state.final.phase !== 'collect' || action['type'] !== 'final-submit' || !wager
        || typeof action['answer'] !== 'string' || !action['answer'].trim() || action['answer'].length > 200
        || state.final.submissions.some((item) => item.teamId === id)) return state;
    return { ...state, final: { ...state.final, submissions: [...state.final.submissions, {
        playerId, teamId: team.id, answer: action['answer'].trim(), wager: wager.wager, review: null
    }] } };
}

export function jeopardyPlayerState(state: JeopardyState): JeopardyState {
    return {
        ...state,
        christmasOffClueIds: [],
        christmasOff: state.christmasOff ? { ...state.christmasOff, participantIds: [...state.christmasOff.participantIds] } : null,
        boards: state.boards.map((board, index) => board.map((category) => ({
            ...category, clues: category.clues.map((clue) => ({
                ...clue,
                question: clue.used || (state.round === index + 1 && state.selectedClueId === clue.id && (!state.christmasOff || state.christmasOff.phase === 'complete')) ? clue.question : '',
                answer: clue.answerRevealed || (state.round === index + 1 && state.selectedClueId === clue.id && state.revealed && (!state.christmasOff || state.christmasOff.phase === 'complete')) ? clue.answer : ''
            }))
        }))) as JeopardyState['boards'],
        final: {
            ...state.final,
            question: state.round === 3 && state.final.phase !== 'wager' ? state.final.question : '',
            answer: state.round === 3 && (state.final.phase === 'review' || state.final.phase === 'complete') ? state.final.answer : '',
            wagers: state.final.wagers.map((item) => ({ ...item, wager: state.final.phase === 'review' || state.final.phase === 'complete' ? item.wager : 0 })),
            submissions: state.round === 3 && (state.final.phase === 'review' || state.final.phase === 'complete') ? state.final.submissions.map((item) => ({ ...item, review: item.review ? { ...item.review } : null })) : []
        }
    };
}

function FinalWager({ team, locked, onAction }: {
    team: JeopardyTeam;
    locked: number | undefined;
    onAction: (action: unknown) => void;
}): ReactNode {
    const [wager, setWager] = useState('');
    if (locked !== undefined) return <p>{team.name}: {locked} locked</p>;
    return <form onSubmit={(event) => {
        event.preventDefault();
        const amount = Number(wager);
        if (!wager.trim() || !Number.isSafeInteger(amount) || amount < 0 || amount > Math.max(0, team.score)) return;
        onAction({ type: 'final-wager', teamId: team.id, wager: amount });
    }}>
        <label>Wager for {team.name}<input type="number" min="0" max={Math.max(0, team.score)} step="1" value={wager} required
            onChange={(event) => { setWager(event.target.value); }} /></label>
        <button type="submit">Lock wager</button>
    </form>;
}

export function JeopardyBoard({ state, isHost, onAction, playerId, players = [] }: {
    state: JeopardyState; isHost: boolean; onAction: (action: unknown) => void; playerId?: string; players?: readonly Player[]
}): ReactNode {
    const [answer, setAnswer] = useState('');
    const [submitted, setSubmitted] = useState(false);
    const clue = selected(state);
    const ownTeam = state.teams.find((team) => playerId && state.playerTeams[playerId] === team.id);
    const wagerLocked = state.final.wagers.some((item) => item.teamId === ownTeam?.id);
    return <section className="jeopardy" aria-label="Christmas Jeopardy">
        <header className="jeopardy-header">
            <h2>{state.round === 3 ? 'Final Jeopardy' : `Christmas Jeopardy — Round ${state.round}`}</h2>
            {isHost && state.round !== 3 && !clue && <button onClick={() => { onAction({ type: 'set-round', round: state.round === 1 ? 2 : 1 }); }}>
                Switch to round {state.round === 1 ? 2 : 1}
            </button>}
            {isHost && state.round !== 3 && !clue && <button onClick={() => { onAction({ type: 'next-round' }); }}>Next round</button>}
        </header>
        <div className="jeopardy-teams">{state.teams.map((team) => <div className={`jeopardy-team jeopardy-team--${team.id}`} key={team.id}>
            <strong>{team.name}</strong><span>{team.score}</span>
        </div>)}</div>
        {state.round !== 3 ? <div className="jeopardy-grid" aria-label="Clue board">
            {state.boards[state.round - 1]!.map((category, index) => <div className="jeopardy-category" key={index}>
                <h3>{category.name}</h3>
                {category.clues.map((item) => <button key={item.id} disabled={!isHost || !!clue}
                    onClick={() => { onAction({ type: item.used ? 'restore-clue' : 'select', clueId: item.id }); }} aria-label={`${category.name}, ${item.value}${item.used ? ', restore used question' : ''}`}>
                    {item.used ? '—' : item.value}{isHost && state.christmasOffClueIds.includes(item.id) ? ' ★' : ''}
                </button>)}
            </div>)}
        </div> : <div className="jeopardy-final">
            <h3>{state.final.category}</h3>
            <p>{state.final.phase === 'wager' ? 'The host locks each team’s wager before the question is revealed.' : state.final.question}</p>
            {state.final.phase === 'wager' && !isHost && ownTeam && <p>{wagerLocked ? 'Your team’s wager is locked.' : 'Waiting for the host to lock your team’s wager.'}</p>}
            {state.final.phase === 'wager' && isHost && <>
                {state.teams.map((team) => <FinalWager key={team.id} team={team} locked={state.final.wagers.find((item) => item.teamId === team.id)?.wager} onAction={onAction} />)}
                <button disabled={!state.teams.every((team) => state.final.wagers.some((item) => item.teamId === team.id))}
                    onClick={() => { onAction({ type: 'final-question' }); }}>Reveal final question</button>
            </>}
            {state.final.phase === 'collect' && !isHost && ownTeam && wagerLocked && (submitted ? <p>Submission sent. Waiting for the host.</p> :
                <form onSubmit={(event) => {
                    event.preventDefault();
                    if (!answer.trim() || answer.length > 200) return;
                    onAction({ type: 'final-submit', answer: answer.trim() });
                    setSubmitted(true);
                }}>
                    <label>Answer for {ownTeam.name}<input value={answer} maxLength={200} required onChange={(event) => { setAnswer(event.target.value); }} /></label>
                    <button type="submit">Submit final answer</button>
                </form>)}
            {state.final.phase === 'collect' && isHost && <button onClick={() => { onAction({ type: 'reveal' }); }}>Close submissions and reveal</button>}
            {(state.final.phase === 'review' || state.final.phase === 'complete') && <>
                <p><strong>Answer:</strong> {state.final.answer}</p>
                <h4>Submissions</h4>
                {state.final.submissions.length === 0 && <p>No submissions.</p>}
                {state.final.submissions.map((submission) => <div className="jeopardy-submission" key={submission.playerId}>
                    <p><strong>{state.teams.find((team) => team.id === submission.teamId)?.name}</strong> ({submission.playerId}): {submission.answer} — wager {submission.wager}</p>
                    {submission.review ? <p>{submission.review.teamId}: {submission.review.correct ? 'Correct' : 'Incorrect'}</p> :
                        isHost && state.final.phase === 'review' && <div className="jeopardy-review">
                            <button onClick={() => { onAction({ type: 'final-review', playerId: submission.playerId, correct: true }); }}>Correct</button>
                            <button onClick={() => { onAction({ type: 'final-review', playerId: submission.playerId, correct: false }); }}>Wrong</button>
                        </div>}
                </div>)}
                {isHost && state.final.phase === 'review' && <button onClick={() => { onAction({ type: 'final-complete' }); }}>Finish final</button>}
                {state.final.phase === 'complete' && <p>Final complete!</p>}
            </>}
        </div>}
        {clue && (!state.christmasOff || state.christmasOff.phase === 'complete') && <div className="jeopardy-overlay" role="dialog" aria-modal="true" aria-label="Selected clue">
            {isHost && <button className="jeopardy-close" aria-label="Close clue" onClick={() => { onAction({ type: 'close' }); }}>×</button>}
            <p className="jeopardy-value">{clue.value}</p>
            {state.christmasOff && <p>Christmas off winner: {players.find((player) => player.id === state.christmasOff?.winnerId)?.name ?? state.christmasOff.winnerId} ({state.teams.find((team) => team.id === state.christmasOff?.winnerTeamId)?.name}) — 100 points and first answer for double value. Wrong answers lose no points.</p>}
            <h2>{isHost && !state.revealed ? <button className="jeopardy-question" onClick={() => { onAction({ type: 'reveal' }); }}>{clue.question}</button> : clue.question}</h2>
            {state.revealed ? <p className="jeopardy-answer">{clue.answer}</p> : isHost ? <button onClick={() => { onAction({ type: 'reveal' }); }}>Reveal answer</button> : <p>Waiting for the answer…</p>}
            {isHost && state.christmasOff && !state.revealed && <p>Host-only answer: {clue.answer}</p>}
            {isHost && !state.christmasOff && <details>
                <summary>Edit this question and answer</summary>
                <ClueTextEditor key={JSON.stringify([clue.id, clue.question, clue.answer])} question={clue.question} answer={clue.answer}
                    onSave={(question, answer) => { onAction({ type: 'edit-clue', clueId: clue.id, question, answer }); }} />
            </details>}
            {isHost && (state.revealed || state.christmasOff?.phase === 'complete') && <div className="jeopardy-awards">{state.teams.map((team) => <div key={team.id}>
                <strong>{team.name}</strong>
                <button disabled={!!state.correctTeamId || state.wrongTeamIds.includes(team.id) || !!(state.christmasOff?.winnerTeamId && team.id !== state.christmasOff.winnerTeamId && !state.wrongTeamIds.includes(state.christmasOff.winnerTeamId))} onClick={() => { onAction({ type: 'award', teamId: team.id, correct: true }); }}>Correct</button>
                <button disabled={(state.christmasOff ? !!state.correctTeamId : state.correctTeamId === team.id) || state.wrongTeamIds.includes(team.id) || !!(state.christmasOff?.winnerTeamId && team.id !== state.christmasOff.winnerTeamId && !state.wrongTeamIds.includes(state.christmasOff.winnerTeamId))} onClick={() => { onAction({ type: 'award', teamId: team.id, correct: false }); }}>Wrong</button>
            </div>)}</div>}
            {isHost && <details>
                <summary>Override team scores</summary>
                {state.teams.map((team) => <TeamScoreOverride key={`${team.id}:${team.score}`} team={team} onAction={onAction} />)}
            </details>}
        </div>}
    </section>;
}
