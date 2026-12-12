import { useEffect, useRef, useState } from 'react';
import { rankCompetitors } from './scoring';
import type { GamePlugin, PlayerGameProps, Round } from './types';

type Point = [number, number];
type Drawing = Point[][];
type Phase = 'words' | 'drawing' | 'guessing' | 'finished';
interface Card {
    id: string;
    artist: string;
    author: string;
    drawing: Drawing;
}
interface State {
    kind: 'host';
    phase: Phase;
    players: string[];
    words: Record<string, string>;
    cards: Card[];
    speakingOrder: string[];
    deadline: number | null;
    guesses: Record<string, Record<string, string>>;
    scores: Record<string, number> | null;
}
interface View {
    kind: 'player';
    phase: Phase;
    players: string[];
    speakingOrder: string[];
    deadline: number | null;
    participant: boolean;
    submittedWord: boolean;
    word: string | null;
    ownDrawing: Drawing | null;
    ownCard: string | null;
    drawings: { id: string; drawing: Drawing }[];
    submittedGuess: boolean;
    results: { scores: Record<string, number>; cards: { id: string; artist: string; author: string; word: string; correct: number }[] } | null;
}

const DURATION = 90_000;
const DELIVERY_GRACE = 2_000;
const MAX_STROKES = 48;
const MAX_POINTS = 192;

function randomIndex(max: number): number {
    const values = new Uint32Array(1);
    const limit = Math.floor(0x1_0000_0000 / max) * max;
    do crypto.getRandomValues(values); while (values[0]! >= limit);
    return values[0]! % max;
}

function shuffle<T>(values: readonly T[]): T[] {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
        const j = randomIndex(i + 1);
        [result[i], result[j]] = [result[j]!, result[i]!];
    }
    return result;
}

function hostState(round: Round): State {
    const data = round.data;
    if (typeof data !== 'object' || data === null || !('kind' in data) || data.kind !== 'host') throw new Error('Invalid Secret Santa host state.');
    return data as State;
}

function validDrawing(value: unknown): value is Drawing {
    if (!Array.isArray(value) || value.length > MAX_STROKES) return false;
    let count = 0;
    for (const stroke of value) {
        if (!Array.isArray(stroke) || stroke.length === 0 || (count += stroke.length) > MAX_POINTS) return false;
        for (const point of stroke) {
            if (!Array.isArray(point) || point.length !== 2
                || !point.every((coordinate: unknown) => Number.isInteger(coordinate) && (coordinate as number) >= 0 && (coordinate as number) <= 255)) return false;
        }
    }
    return true;
}

export function appendSecretSantaPoint(drawing: Drawing, point: Point, start: boolean): Drawing {
    if (start && drawing.length >= MAX_STROKES) return drawing;
    const last = drawing.at(-1)?.at(-1);
    if (!start && (!last || (last[0] - point[0]) ** 2 + (last[1] - point[1]) ** 2 < 9)) return drawing;
    let next = drawing.map((stroke) => [...stroke]);
    if (next.reduce((sum, stroke) => sum + stroke.length, 0) >= MAX_POINTS) {
        next = next.map((stroke) => stroke.filter((_, index) => index === 0 || index === stroke.length - 1 || index % 2 === 0));
        if (next.reduce((sum, stroke) => sum + stroke.length, 0) >= MAX_POINTS) return drawing;
    }
    if (start) next.push([point]);
    else next[next.length - 1]!.push(point);
    return next;
}

function correctVotes(data: State, card: Card): number {
    return data.players.filter((id) => id !== card.artist && data.guesses[id]?.[card.id] === card.artist).length;
}

function playerRound(round: Round, playerId: string): Round {
    const data = hostState(round);
    const participant = data.players.includes(playerId);
    const own = participant ? data.cards.find((card) => card.artist === playerId) : undefined;
    const finished = data.phase === 'finished';
    const view: View = {
        kind: 'player', phase: data.phase, players: data.players, speakingOrder: data.speakingOrder,
        deadline: data.deadline, participant,
        submittedWord: participant && Object.hasOwn(data.words, playerId),
        word: data.phase === 'drawing' && own ? data.words[own.author]! : null,
        ownDrawing: data.phase === 'drawing' && own ? own.drawing : null,
        ownCard: data.phase === 'guessing' && own ? own.id : null,
        drawings: data.phase === 'guessing' || finished ? data.cards.map(({ id, drawing }) => ({ id, drawing })) : [],
        submittedGuess: participant && Object.hasOwn(data.guesses, playerId),
        results: finished ? {
            scores: data.scores!,
            cards: data.cards.map((card) => ({ id: card.id, artist: card.artist, author: card.author, word: data.words[card.author]!, correct: correctVotes(data, card) }))
        } : null
    };
    return { ...round, data: view };
}

function DrawingImage({ drawing }: { drawing: Drawing }): React.ReactNode {
    return <svg viewBox="0 0 255 255" role="img" aria-label="Anonymous drawing" style={{ width: '100%', maxWidth: 240, background: 'white', border: '1px solid #888' }}>
        {drawing.map((stroke, index) => <polyline key={index} points={stroke.map((point) => point.join(',')).join(' ')}
            fill="none" stroke="black" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />)}
        {drawing.filter((stroke) => stroke.length === 1).map((stroke, index) => <circle key={`dot-${index}`} cx={stroke[0]![0]} cy={stroke[0]![1]} r="2" fill="black" />)}
    </svg>;
}

function DrawingPad({ send, deadline, hostClockOffset, initialDrawing }: { send: (action: unknown) => void; deadline: number; hostClockOffset: number; initialDrawing: Drawing }): React.ReactNode {
    const [drawing, setDrawing] = useState<Drawing>(initialDrawing);
    const drawingRef = useRef<Drawing>(initialDrawing);
    const active = useRef<number | null>(null);
    const dirty = useRef(false);
    const sendRef = useRef(send);
    useEffect(() => { sendRef.current = send; }, [send]);
    const flush = (): void => {
        if (dirty.current) {
            dirty.current = false;
            sendRef.current({ type: 'drawing', drawing: drawingRef.current });
        }
    };
    useEffect(() => {
        const save = (): void => {
            if (dirty.current) {
                dirty.current = false;
                sendRef.current({ type: 'drawing', drawing: drawingRef.current });
            }
        };
        const interval = window.setInterval(save, 250);
        const timeout = window.setTimeout(save, Math.max(0, deadline - (Date.now() - hostClockOffset) - 250));
        return () => { clearInterval(interval); clearTimeout(timeout); save(); };
    }, [deadline, hostClockOffset]);
    const update = (next: Drawing): void => { drawingRef.current = next; dirty.current = true; setDrawing(next); };
    const point = (event: React.PointerEvent<SVGSVGElement>): Point => {
        const rect = event.currentTarget.getBoundingClientRect();
        return [
            Math.max(0, Math.min(255, Math.round((event.clientX - rect.left) / rect.width * 255))),
            Math.max(0, Math.min(255, Math.round((event.clientY - rect.top) / rect.height * 255)))
        ];
    };
    const addPoint = (event: React.PointerEvent<SVGSVGElement>, start: boolean): void => {
        if (Date.now() - hostClockOffset >= deadline) return;
        const current = drawingRef.current;
        const next = appendSecretSantaPoint(current, point(event), start);
        if (next !== current) update(next);
    };
    return <>
        <p>Draw with the black marker. Do not write your name or otherwise identify yourself. Your work saves automatically.</p>
        <svg viewBox="0 0 255 255" aria-label="Drawing pad" role="img"
            style={{ width: '100%', maxWidth: 360, background: 'white', border: '1px solid #888', touchAction: 'none' }}
            onPointerDown={(event) => { if (active.current !== null) return; active.current = event.pointerId; event.currentTarget.setPointerCapture(event.pointerId); addPoint(event, true); }}
            onPointerMove={(event) => { if (active.current === event.pointerId) addPoint(event, false); }}
            onPointerUp={(event) => { if (active.current === event.pointerId) { addPoint(event, false); active.current = null; flush(); } }}
            onPointerCancel={(event) => { if (active.current === event.pointerId) { active.current = null; flush(); } }}
            onLostPointerCapture={(event) => { if (active.current === event.pointerId) { active.current = null; flush(); } }}>
            {drawing.map((stroke, index) => <polyline key={index} points={stroke.map((p) => p.join(',')).join(' ')}
                fill="none" stroke="black" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />)}
            {drawing.filter((stroke) => stroke.length === 1).map((stroke, index) => <circle key={`dot-${index}`} cx={stroke[0]![0]} cy={stroke[0]![1]} r="2" fill="black" />)}
        </svg>
        <p><button type="button" onClick={() => { if (Date.now() - hostClockOffset < deadline) update([]); }}>Clear drawing</button></p>
    </>;
}

function SecretSantaView({ round, playerId, players, send, hostClockOffset = 0 }: PlayerGameProps): React.ReactNode {
    const data = round.data as View;
    const [word, setWord] = useState('');
    const [guesses, setGuesses] = useState<Record<string, string>>({});
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 250);
        return () => { clearInterval(timer); };
    }, []);
    const display = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    return <>
        {!data.participant && <p>This game is underway. You can play in the next game.</p>}
        {data.phase === 'words' && (data.participant && !data.submittedWord
            ? <form onSubmit={(event) => { event.preventDefault(); if (word.trim()) send({ type: 'word', word: word.trim() }); }}>
                <label htmlFor="secret-santa-word">Your secret word or short phrase</label>
                <input id="secret-santa-word" value={word} onChange={(event) => { setWord(event.target.value); }} maxLength={60} required />
                <button type="submit" disabled={!word.trim()}>Submit</button>
            </form> : <p>Waiting for everyone to submit a secret word or phrase.</p>)}
        {data.phase === 'drawing' && <>
            <p role="status">{Math.max(0, Math.ceil(((data.deadline ?? 0) - (now - hostClockOffset)) / 1000))} seconds left to draw.</p>
            {data.participant && data.word !== null && <><p>Your private prompt: <strong>{data.word}</strong></p>
                <DrawingPad send={send} deadline={data.deadline!} hostClockOffset={hostClockOffset} initialDrawing={data.ownDrawing ?? []} /></>}
        </>}
        {data.phase === 'guessing' && <>
            <p>Give spoken clues in person in this order, without identifying your drawing:</p>
            <ol>{data.speakingOrder.map((id) => <li key={id}>{display(id)}</li>)}</ol>
            <p>Guess the artist of every drawing except your own. Earn one point per correct guess, unless all are correct, which earns zero.
                Each prompt author gets one point for their drawing if it ties for the most correct guesses (at least one).</p>
            <form onSubmit={(event) => { event.preventDefault(); send({ type: 'guesses', guesses }); }}>
                {data.drawings.map((card, index) => <div key={card.id}>
                    <h3>Drawing {index + 1}</h3><DrawingImage drawing={card.drawing} />
                    {data.participant && (data.ownCard === card.id ? <p>Your drawing</p> : !data.submittedGuess && <label>
                        Artist <select value={guesses[card.id] ?? ''} required onChange={(event) => { setGuesses({ ...guesses, [card.id]: event.target.value }); }}>
                            <option value="">Choose an artist</option>
                            {data.players.filter((id) => id !== playerId).map((id) => <option key={id} value={id}>{display(id)}</option>)}
                        </select>
                    </label>)}
                </div>)}
                {data.participant && (data.submittedGuess ? <p>Guesses submitted. Waiting for the others.</p> : <button type="submit">Submit guesses</button>)}
            </form>
        </>}
        {data.phase === 'finished' && data.results && <>
            <h3>Round scores</h3>
            <ul>{data.players.map((id) => <li key={id}>{display(id)}: {data.results!.scores[id]} points</li>)}</ul>
            {data.drawings.map((card, index) => {
                const result = data.results!.cards.find((item) => item.id === card.id)!;
                return <div key={card.id}><h3>Drawing {index + 1}</h3><DrawingImage drawing={card.drawing} />
                    <p>Artist: {display(result.artist)}. Prompt: {result.word} (by {display(result.author)}). Correct guesses: {result.correct}.</p></div>;
            })}
        </>}
    </>;
}

export const secretSanta: GamePlugin = {
    id: 'secret-santa',
    name: 'Secret Santa',
    manualOnly: true,
    instructions: 'Submit a word or phrase, draw someone else’s prompt in 90 seconds, then give spoken clues and guess the artists. Earn one point per correct guess unless all are correct, which scores zero. Each prompt author gets one point for their drawing if it ties for the most correct guesses (at least one).',
    createRound: (ids) => {
        if (ids.length < 3 || ids.length > 24 || new Set(ids).size !== ids.length
            || ids.some((id) => typeof id !== 'string' || id.length === 0 || id.length > 128)) {
            throw new Error('Secret Santa needs 3 to 24 different players.');
        }
        return { id: crypto.randomUUID(), gameId: 'secret-santa', data: {
            kind: 'host', phase: 'words', players: [...ids], words: {}, cards: [],
            speakingOrder: shuffle(ids), deadline: null, guesses: {}, scores: null
        } satisfies State };
    },
    addPlayer: (round) => round,
    playerRound,
    play: (round, playerId, action) => {
        const data = hostState(round);
        if (!data.players.includes(playerId) || typeof action !== 'object' || action === null || !('type' in action)) return null;
        if (data.phase === 'words' && action.type === 'word' && 'word' in action && typeof action.word === 'string'
            && !Object.hasOwn(data.words, playerId)) {
            const word = action.word.trim();
            if (!word || word.length > 60 || Array.from(word).some((char) => {
                const code = char.charCodeAt(0);
                return code < 32 || (code >= 127 && code <= 159);
            })) return null;
            const words = { ...data.words, [playerId]: word };
            if (Object.keys(words).length !== data.players.length) return { round: { ...round, data: { ...data, words } }, points: 0 };
            let authors: string[];
            do authors = shuffle(data.players); while (authors.some((id, index) => id === data.players[index]));
            const cards = shuffle(data.players.map((artist, index): Card => ({ id: crypto.randomUUID(), artist, author: authors[index]!, drawing: [] })));
            return { round: { ...round, data: { ...data, words, cards, phase: 'drawing', deadline: Date.now() + DURATION } }, points: 0 };
        }
        if (data.phase === 'drawing' && Date.now() < data.deadline! + DELIVERY_GRACE && action.type === 'drawing' && 'drawing' in action && validDrawing(action.drawing)) {
            const drawing = action.drawing.map((stroke) => stroke.map(([x, y]): Point => [x, y]));
            const cards = data.cards.map((card) => card.artist === playerId ? { ...card, drawing } : card);
            return { round: { ...round, data: { ...data, cards } }, points: 0 };
        }
        if (data.phase === 'guessing' && action.type === 'guesses' && 'guesses' in action && typeof action.guesses === 'object'
            && action.guesses !== null && !Array.isArray(action.guesses) && !Object.hasOwn(data.guesses, playerId)) {
            const supplied = action.guesses as Record<string, unknown>;
            const cards = data.cards.filter((card) => card.artist !== playerId);
            if (Object.keys(supplied).length !== cards.length || cards.some((card) => !Object.hasOwn(supplied, card.id)
                || typeof supplied[card.id] !== 'string' || supplied[card.id] === playerId || !data.players.includes(supplied[card.id] as string))) return null;
            const ballot = Object.fromEntries(cards.map((card) => [card.id, supplied[card.id] as string]));
            const guesses = { ...data.guesses, [playerId]: ballot };
            if (Object.keys(guesses).length !== data.players.length) return { round: { ...round, data: { ...data, guesses } }, points: 0 };
            const completed = { ...data, guesses };
            const scores = Object.fromEntries(data.players.map((id) => {
                const eligible = data.cards.filter((card) => card.artist !== id);
                const correct = eligible.filter((card) => guesses[id]![card.id] === card.artist).length;
                return [id, correct === eligible.length ? 0 : correct];
            }));
            const counts = data.cards.map((card) => correctVotes(completed, card));
            const max = Math.max(...counts);
            if (max > 0) data.cards.forEach((card, index) => { if (counts[index] === max) scores[card.author]!++; });
            const placements = rankCompetitors(data.players.map((id) => ({ players: [id], value: scores[id]! })));
            return { round: { ...round, data: { ...completed, phase: 'finished', scores } }, points: 0, awards: scores, placements };
        }
        return null;
    },
    tick: (round, now) => {
        const data = hostState(round);
        if (data.phase !== 'drawing' || now < data.deadline! + DELIVERY_GRACE) return null;
        return { round: { ...round, data: { ...data, phase: 'guessing', deadline: null } } };
    },
    PlayerView: SecretSantaView
};
