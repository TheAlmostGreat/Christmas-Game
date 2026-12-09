import { useState } from 'react';
import type { GamePlugin, PlayerGameProps, Round } from './types';
import '../styles/merry-mug-match.css';

interface Face { eyes: number; nose: number; smile: number }
interface MatchState {
    order: string[];
    target: Face;
    entries: Record<string, Face>;
    winners: string[];
    finished: boolean;
}

const state = (round: Round): MatchState => round.data as MatchState;
const randomFeature = (): number => Math.floor(Math.random() * 11);
const difference = (a: Face, b: Face): number => Math.abs(a.eyes - b.eyes) + Math.abs(a.nose - b.nose) + Math.abs(a.smile - b.smile);

function FaceArt({ face, label }: { face: Face; label: string }): React.ReactNode {
    return <figure className="mug-face">
        <svg viewBox="0 0 160 160" role="img" aria-label={`${label}: eyes ${face.eyes}, nose ${face.nose}, smile ${face.smile}`}>
            <g stroke="var(--ink)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M25 51 Q30 12 79 15 Q119 8 137 47 L122 53 Q84 37 25 57 Z" fill="var(--candy)" />
                <circle cx="130" cy="43" r="9" fill="var(--snow)" />
                <circle cx="80" cy="91" r="57" fill="var(--cream)" />
                <path d="M25 51 Q80 42 129 51 L126 65 Q80 56 28 65 Z" fill="var(--snow)" />
                <ellipse cx="57" cy={72 + face.eyes * 2} rx="5" ry="7" fill="var(--ink)" />
                <ellipse cx="103" cy={72 + face.eyes * 2} rx="5" ry="7" fill="var(--ink)" />
                <circle cx="80" cy={91 + face.nose * 2} r="7" fill="var(--candy)" />
                <path d={`M58 127 Q80 ${117 + face.smile * 3} 102 127`} fill="none" strokeWidth="4" />
            </g>
        </svg>
        <figcaption>{label}</figcaption>
    </figure>;
}

function MatchView({ round, playerId, players, send }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    const [face, setFace] = useState<Face>({ eyes: 5, nose: 5, smile: 5 });
    if (!data.order.includes(playerId)) return <p>This contest is underway. You can play in the next game.</p>;
    const submitted = data.entries[playerId];
    const shown = submitted ?? face;
    const labels: Record<keyof Face, string> = { eyes: 'Eye height', nose: 'Nose height', smile: 'Smile' };
    const display = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    return <section className="mug-game">
        <p>Match the target elf using the sliders, then lock your face. The closest match wins 5 points; tied winners earn 2 each.</p>
        <p><strong>{Object.keys(data.entries).length} / {data.order.length} faces locked</strong></p>
        <div className="mug-faces"><FaceArt face={data.target} label="Target" /><FaceArt face={shown} label="Your face" /></div>
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'You tied for first!' : `${data.winners.map(display).join(', ')} ${data.winners.length === 1 ? 'wins' : 'tie for first'}.`}
            {' '}Your difference: {difference(shown, data.target)}.</p>
            : submitted ? <p role="status">Face locked. Waiting for the other players.</p>
                : <>
                    {(Object.keys(labels) as (keyof Face)[]).map((key) => <label className="mug-control" key={key}>
                        <span>{labels[key]}: {face[key]}</span>
                        <input type="range" min="0" max="10" step="1" value={face[key]}
                            onChange={(event) => { setFace({ ...face, [key]: Number(event.target.value) }); }} />
                    </label>)}
                    <button type="button" onClick={() => { send(face); }}>Lock face</button>
                </>}
    </section>;
}

export const merryMugMatch: GamePlugin = {
    id: 'merry-mug-match',
    name: 'Merry Mug Match',
    previewPlayerCount: 4,
    createRound: (ids) => {
        if (ids.length < 2 || ids.length > 12 || new Set(ids).size !== ids.length) {
            throw new Error('Merry Mug Match needs 2 to 12 different players.');
        }
        return { id: crypto.randomUUID(), gameId: 'merry-mug-match', data: {
            order: [...ids], target: { eyes: randomFeature(), nose: randomFeature(), smile: randomFeature() },
            entries: {}, winners: [], finished: false
        } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round);
        if (data.finished || !data.order.includes(playerId) || Object.hasOwn(data.entries, playerId)
            || typeof action !== 'object' || action === null
            || !('eyes' in action) || !('nose' in action) || !('smile' in action)) return null;
        const { eyes, nose, smile } = action;
        if (typeof eyes !== 'number' || typeof nose !== 'number' || typeof smile !== 'number'
            || ![eyes, nose, smile].every((value) => Number.isInteger(value) && value >= 0 && value <= 10)) return null;
        const entries = { ...data.entries, [playerId]: { eyes, nose, smile } };
        const finished = data.order.every((id) => Object.hasOwn(entries, id));
        const best = finished ? Math.min(...data.order.map((id) => difference(entries[id]!, data.target))) : 0;
        const winners = finished ? data.order.filter((id) => difference(entries[id]!, data.target) === best) : [];
        const awards = finished ? Object.fromEntries(winners.map((id) => [id, winners.length === 1 ? 5 : 2])) : undefined;
        return { round: { ...round, data: { ...data, entries, finished, winners } }, points: 0, ...(awards ? { awards } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = state(round);
        if (data.finished || !data.order.includes(id) || Object.hasOwn(data.entries, id)) return null;
        const near = (value: number): number => Math.max(0, Math.min(10, value + Math.floor(Math.random() * 5) - 2));
        return { eyes: near(data.target.eyes), nose: near(data.target.nose), smile: near(data.target.smile) };
    },
    PlayerView: MatchView
};
