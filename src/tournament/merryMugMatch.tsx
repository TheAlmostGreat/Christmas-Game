import type { GamePlugin, PlayerGameProps, Round } from './types';
import PartyArena, { type ArenaPoint, type ArenaProp } from './PartyArena';
import { rankCompetitors } from './scoring';
import '../styles/merry-mug-match.css';

interface Face { eyes: number; nose: number; smile: number }
interface MatchState {
    order: string[];
    target: Face;
    entries: Record<string, Face>;
    winners: string[];
    finished: boolean;
    positions: Record<string, ArenaPoint>;
    drafts: Record<string, Face>;
}

const state = (round: Round): MatchState => round.data as MatchState;
const randomFeature = (): number => Math.floor(Math.random() * 11);
const difference = (a: Face, b: Face): number => Math.abs(a.eyes - b.eyes) + Math.abs(a.nose - b.nose) + Math.abs(a.smile - b.smile);

const keys = ['eyes', 'nose', 'smile'] as const;
const stationX = [-3, 0, 3];
const faceProps = (face: Face, x: number, prefix: string): ArenaProp[] => [
    { id: `${prefix}-face`, kind: 'face', x, z: -4.5, width: 2, height: 2, color: '#f4d8ac' },
    ...[-0.45, 0.45].map((dx, i): ArenaProp => ({ id: `${prefix}-eye-${i}`, kind: 'box', x: x + dx, z: -4, y: 1.1 + face.eyes * 0.07, width: 0.18, depth: 0.18, height: 0.18, color: '#222222' })),
    { id: `${prefix}-nose`, kind: 'box', x, z: -4, y: 0.65 + face.nose * 0.07, width: 0.25, depth: 0.2, height: 0.25, color: '#d83c4c' },
    { id: `${prefix}-smile`, kind: 'box', x, z: -4, y: 0.2 + face.smile * 0.05, width: 0.8, depth: 0.2, height: 0.12, color: '#222222' }
];

function MatchView({ round, playerId, players, send }: PlayerGameProps): React.ReactNode {
    const data = state(round);
    if (!data.order.includes(playerId)) return <p>This contest is underway. You can play in the next game.</p>;
    const submitted = data.entries[playerId];
    const shown = submitted ?? data.drafts[playerId]!;
    const position = data.positions[playerId]!;
    const nearestLane = stationX.reduce((best, x, i) => Math.abs(x - position.x) < Math.abs(stationX[best]! - position.x) ? i : best, 0);
    const nearestValue = Math.max(0, Math.min(10, Math.round((2.5 - position.z) * 2)));
    const canSet = Math.hypot(position.x - stationX[nearestLane]!, position.z - (2.5 - nearestValue / 2)) <= 1;
    const display = (id: string): string => players?.find((player) => player.id === id)?.name ?? 'Player';
    return <section className="mug-game">
        <p>Match the target face. Walk to a tile in the eyes, nose, or smile lane and select it to set that feature; the far end is 10 and the near end is 0. Lock when ready. Closest ranks first.</p>
        <p><strong>{Object.keys(data.entries).length} / {data.order.length} faces locked</strong></p>
        <p>Target: eyes {data.target.eyes}, nose {data.target.nose}, smile {data.target.smile}. Yours: eyes {shown.eyes}, nose {shown.nose}, smile {shown.smile}.</p>
        <PartyArena players={players} label="Mug match: walk along the left eyes lane, middle nose lane, or right smile lane."
            size={6} playerId={playerId}
            actors={data.order.map((id) => ({ id, ...data.positions[id]!, label: display(id) }))}
            props={[...faceProps(data.target, -3, 'target'), ...faceProps(shown, 3, 'your'),
                ...stationX.flatMap((x, i) => Array.from({ length: 11 }, (_, value): ArenaProp => ({ id: `feature-${i}-${value}`, kind: 'box', x, z: 2.5 - value / 2, width: 0.65, depth: 0.32, height: 0.12, color: ['#305b9e', '#e13d45', '#e9b52e'][i]! })))]}
            onMove={!data.finished && !submitted ? (point) => {
                const current = data.positions[playerId]!, distance = Math.hypot(point.x - current.x, point.z - current.z);
                if (!distance) return;
                const step = Math.min(1.4, distance) / distance;
                send({ type: 'move', x: current.x + (point.x - current.x) * step, z: current.z + (point.z - current.z) * step });
            } : undefined}
            onSelect={!data.finished && !submitted ? (id) => {
                const match = /^feature-(\d+)-(\d+)$/.exec(id);
                if (match) send({ type: 'feature', lane: Number(match[1]), value: Number(match[2]) });
            } : undefined} />
        {data.finished ? <p role="status">{data.winners.includes(playerId) ? data.winners.length === 1 ? 'You win!' : 'You tied for first!' : `${data.winners.map(display).join(', ')} ${data.winners.length === 1 ? 'wins' : 'tie for first'}.`}
            {' '}Your difference: {difference(shown, data.target)}.</p>
            : submitted ? <p role="status">Face locked. Waiting for the other players.</p>
                : <><button type="button" disabled={!canSet} onClick={() => { send({ type: 'feature', lane: nearestLane, value: nearestValue }); }}>Set nearby {keys[nearestLane]} to {nearestValue}</button>
                    <button type="button" onClick={() => { send({ type: 'lock' }); }}>Lock face</button></>}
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
            entries: {}, winners: [], finished: false,
            positions: Object.fromEntries(ids.map((id, i) => [id, { x: (i % 6 - 2.5) * 1.2, z: i < 6 ? 4 : 5 }])),
            drafts: Object.fromEntries(ids.map((id) => [id, { eyes: 5, nose: 5, smile: 5 }]))
        } };
    },
    addPlayer: (round) => round,
    play: (round, playerId, action) => {
        const data = state(round);
        if (data.finished || !data.order.includes(playerId) || Object.hasOwn(data.entries, playerId)
            || typeof action !== 'object' || action === null || !('type' in action)) return null;
        if (action.type === 'move') {
            if (!('x' in action) || !('z' in action) || typeof action.x !== 'number' || typeof action.z !== 'number'
                || !Number.isFinite(action.x) || !Number.isFinite(action.z) || Math.abs(action.x) > 5.5 || Math.abs(action.z) > 5.5
                || Math.hypot(action.x - data.positions[playerId]!.x, action.z - data.positions[playerId]!.z) > 1.5) return null;
            return { round: { ...round, data: { ...data, positions: { ...data.positions, [playerId]: { x: action.x, z: action.z } } } }, points: 0 };
        }
        if (action.type === 'feature') {
            if (!('lane' in action) || !('value' in action) || typeof action.lane !== 'number' || typeof action.value !== 'number'
                || !Number.isInteger(action.lane) || action.lane < 0 || action.lane > 2
                || !Number.isInteger(action.value) || action.value < 0 || action.value > 10
                || Math.hypot(data.positions[playerId]!.x - stationX[action.lane]!, data.positions[playerId]!.z - (2.5 - action.value / 2)) > 1) return null;
            const draft = { ...data.drafts[playerId]!, [keys[action.lane]!]: action.value };
            return { round: { ...round, data: { ...data, drafts: { ...data.drafts, [playerId]: draft } } }, points: 0 };
        }
        if (action.type !== 'lock') return null;
        const entries = { ...data.entries, [playerId]: data.drafts[playerId]! };
        const finished = data.order.every((id) => Object.hasOwn(entries, id));
        const best = finished ? Math.min(...data.order.map((id) => difference(entries[id]!, data.target))) : 0;
        const winners = finished ? data.order.filter((id) => difference(entries[id]!, data.target) === best) : [];
        const awards = finished ? Object.fromEntries(winners.map((id) => [id, winners.length === 1 ? 5 : 2])) : undefined;
        const placements = finished ? rankCompetitors(data.order.map((id) => ({ players: [id], value: -difference(entries[id]!, data.target) }))) : undefined;
        return { round: { ...round, data: { ...data, entries, finished, winners } }, points: 0, ...(awards ? { awards, placements } : {}) };
    },
    previewBotAction: (round, id) => {
        const data = state(round);
        if (data.finished || !data.order.includes(id) || Object.hasOwn(data.entries, id)) return null;
        const lane = keys.findIndex((key) => data.drafts[id]![key] !== data.target[key]);
        if (lane < 0) return { type: 'lock' };
        const current = data.positions[id]!, x = stationX[lane]!, z = 2.5 - data.target[keys[lane]!] / 2;
        if (Math.hypot(current.x - x, current.z - z) <= 1) return { type: 'feature', lane, value: data.target[keys[lane]!] };
        const distance = Math.hypot(x - current.x, z - current.z);
        const step = Math.min(1.4, distance) / distance;
        return { type: 'move', x: current.x + (x - current.x) * step, z: current.z + (z - current.z) * step };
    },
    PlayerView: MatchView
};
