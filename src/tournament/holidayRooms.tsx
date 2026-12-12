import { useEffect, useState } from 'react';
import type { GamePlugin, Placements, Player, PlayerGameProps, Round } from './types';
import { rankCompetitors } from './scoring';
import HolidayRoomsArt from '@/components/HolidayRoomsArt';

type Team = 'festive' | 'mischief';
type Room = 'gingerbread' | 'snowglobe';
type Goal = 'santa' | 'spoiler' | 'apartSanta' | 'travel' | 'leader';
type Sharing = 'both' | 'color' | 'role' | 'none';
type Leadership = 'vote' | 'host';

interface Card {
    name: string;
    team: Team;
    goal?: Goal;
}
interface Participant {
    id: string;
    room: Room;
    card: Card;
    traveled: boolean;
    led: boolean;
}
interface Settings {
    rounds: number;
    minutes: number;
    exchange: number;
    sharing: Sharing;
    leadership: Leadership;
}
interface RoomsData {
    kind: 'host';
    phase: 'setup' | 'playing' | 'finished';
    players: Participant[];
    settings: Settings;
    roundNumber: number;
    deadline: number | null;
    leaders: Record<Room, string | null>;
    votes: Record<string, string>;
    selections: Record<Room, string[]>;
    winners: Team | null;
}
interface PlayerData {
    kind: 'player';
    phase: RoomsData['phase'];
    settings: Settings;
    roundNumber: number;
    deadline: number | null;
    self: Participant | null;
    roomPlayers: string[];
    leader: string | null;
    vote: string | null;
    selected: string[];
    results: Participant[] | null;
    winners: Team | null;
}
const rooms: Room[] = ['gingerbread', 'snowglobe'];
const roomNames: Record<Room, string> = { gingerbread: 'Gingerbread Room', snowglobe: 'Snow Globe Room' };
const teamNames: Record<Team, string> = { festive: 'Festive (green)', mischief: 'Mischief (red)' };
const goalDescriptions: Record<Goal, string> = {
    santa: 'Finish in Santa’s room.',
    spoiler: 'Finish in the Holiday Spoiler’s room.',
    apartSanta: 'Finish in the other room from Santa.',
    travel: 'Change rooms at least once.',
    leader: 'Be a room leader at least once.'
};
const specials: Record<Team, { name: string; goal: Goal }[]> = {
    festive: [
        { name: 'Santa’s Helper', goal: 'santa' }, { name: 'Sleigh Scout', goal: 'spoiler' },
        { name: 'Gift Courier', goal: 'apartSanta' }, { name: 'Traveling Caroler', goal: 'travel' },
        { name: 'Head Elf', goal: 'leader' }
    ],
    mischief: [
        { name: 'Santa’s Shadow', goal: 'santa' }, { name: 'Spoiler’s Sidekick', goal: 'spoiler' },
        { name: 'Snowstorm Maker', goal: 'apartSanta' }, { name: 'Wandering Trickster', goal: 'travel' },
        { name: 'Chief Prankster', goal: 'leader' }
    ]
};

function shuffle<T>(values: readonly T[]): T[] {
    const result = [...values];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [result[i], result[j]] = [result[j]!, result[i]!];
    }
    return result;
}

function hostData(round: Round): RoomsData {
    const data = round.data;
    if (typeof data !== 'object' || data === null || !('kind' in data) || data.kind !== 'host') throw new Error('Invalid Christmas Kaboom host state.');
    return data as RoomsData;
}

function createRound(ids: string[]): Round {
    if (ids.length < 6 || ids.length > 24 || new Set(ids).size !== ids.length) {
        throw new Error('Christmas Kaboom needs 6 to 24 different connected players.');
    }
    const shuffledIds = shuffle(ids);
    const teams: Team[] = shuffle(Array.from({ length: ids.length }, (_, i) => i < Math.ceil(ids.length / 2) ? 'festive' : 'mischief'));
    const uniqueCount = Math.min(2 + specials.festive.length + specials.mischief.length, Math.floor(ids.length * 3 / 4));
    const cards: Record<Team, Card[]> = {
        festive: [{ name: 'Santa', team: 'festive' }],
        mischief: [{ name: 'Holiday Spoiler', team: 'mischief' }]
    };
    const available = { festive: shuffle(specials.festive), mischief: shuffle(specials.mischief) };
    for (let i = 2; i < uniqueCount; i++) {
        const team: Team = i % 2 === 0 ? 'festive' : 'mischief';
        const special = available[team].pop()!;
        cards[team].push({ ...special, team });
    }
    for (const team of ['festive', 'mischief'] as const) {
        while (cards[team].length < teams.filter((value) => value === team).length) {
            cards[team].push({ name: team === 'festive' ? 'Festive Friend' : 'Mischief Maker', team });
        }
        cards[team] = shuffle(cards[team]);
    }
    const players = shuffledIds.map((id, i): Participant => ({
        id, room: i < Math.ceil(ids.length / 2) ? 'gingerbread' : 'snowglobe',
        card: cards[teams[i]!].pop()!, traveled: false, led: false
    }));
    return { id: crypto.randomUUID(), gameId: 'holiday-rooms', data: {
        kind: 'host', phase: 'setup', players,
        settings: { rounds: 3, minutes: 3, exchange: 1, sharing: 'both', leadership: 'vote' },
        roundNumber: 0, deadline: null, leaders: { gingerbread: null, snowglobe: null },
        votes: {}, selections: { gingerbread: [], snowglobe: [] }, winners: null
    } satisfies RoomsData };
}

function playerRound(round: Round, playerId: string): Round {
    const data = hostData(round);
    const self = data.phase === 'setup' ? null : data.players.find((player) => player.id === playerId) ?? null;
    const result: PlayerData = {
        kind: 'player', phase: data.phase, settings: data.settings, roundNumber: data.roundNumber,
        deadline: data.deadline, self,
        roomPlayers: self ? data.players.filter((player) => player.room === self.room).map((player) => player.id) : [],
        leader: self ? data.leaders[self.room] : null,
        vote: self ? data.votes[playerId] ?? null : null,
        selected: self && data.leaders[self.room] === playerId ? data.selections[self.room] : [],
        results: data.phase === 'finished' ? data.players : null, winners: data.winners
    };
    return { ...round, data: result };
}

function parseSettings(value: unknown, data: RoomsData): Settings {
    if (typeof value !== 'object' || value === null) throw new Error('Choose game settings.');
    const settings = value as Settings;
    const smaller = Math.floor(data.players.length / 2);
    if (!Number.isInteger(settings.rounds) || settings.rounds < 1 || settings.rounds > 5
        || !Number.isInteger(settings.minutes) || settings.minutes < 0 || settings.minutes > 30
        || !Number.isInteger(settings.exchange) || settings.exchange < 1 || settings.exchange > smaller
        || !['both', 'role', 'color', 'none'].includes(settings.sharing)
        || !['vote', 'host'].includes(settings.leadership)) throw new Error('Invalid game settings.');
    return { rounds: settings.rounds, minutes: settings.minutes, exchange: settings.exchange, sharing: settings.sharing, leadership: settings.leadership };
}

function startTimer(data: RoomsData): void {
    data.deadline = data.settings.minutes ? Date.now() + data.settings.minutes * 60_000 : null;
}

function finish(data: RoomsData): Record<string, number> {
    const santa = data.players.find((player) => player.card.name === 'Santa')!;
    const spoiler = data.players.find((player) => player.card.name === 'Holiday Spoiler')!;
    data.winners = santa.room === spoiler.room ? 'mischief' : 'festive';
    data.phase = 'finished';
    data.deadline = null;
    return Object.fromEntries(data.players.map((player) => {
        const goal = player.card.goal;
        const bonus = goal === 'santa' ? player.room === santa.room
            : goal === 'spoiler' ? player.room === spoiler.room
                : goal === 'apartSanta' ? player.room !== santa.room
                    : goal === 'travel' ? player.traveled
                        : goal === 'leader' ? player.led : false;
        return [player.id, Number(player.card.team === data.winners) + Number(bonus)];
    }));
}

export function holidayRoomsAdmin(round: Round, action: unknown): { round: Round; awards?: Record<string, number>; placements?: Placements } {
    const data = structuredClone(hostData(round));
    if (typeof action !== 'object' || action === null || !('type' in action)) throw new Error('Invalid host action.');
    if (action.type === 'start' && data.phase === 'setup' && 'settings' in action) {
        data.settings = parseSettings(action.settings, data);
        data.phase = 'playing';
        data.roundNumber = 1;
        startTimer(data);
    } else if (action.type === 'leader' && data.phase === 'playing' && data.settings.leadership === 'host'
        && 'playerId' in action && typeof action.playerId === 'string') {
        const player = data.players.find((item) => item.id === action.playerId);
        if (!player) throw new Error('That player is not in this game.');
        data.leaders[player.room] = player.id;
        data.selections[player.room] = [];
        player.led = true;
    } else if (action.type === 'advance' && data.phase === 'playing') {
        if (data.roundNumber === data.settings.rounds) {
            const awards = finish(data);
            const placements = rankCompetitors(data.players.map((player) => ({ players: [player.id], value: Number(player.card.team === data.winners) })));
            return { round: { ...round, data }, awards, placements };
        }
        if (rooms.some((room) => !data.leaders[room] || data.selections[room].length !== data.settings.exchange)) {
            throw new Error('Each room needs a leader and the required travelers before advancing.');
        }
        for (const room of rooms) {
            for (const id of data.selections[room]) {
                const player = data.players.find((item) => item.id === id && item.room === room);
                if (!player) throw new Error('Invalid traveler selection.');
                player.room = room === 'gingerbread' ? 'snowglobe' : 'gingerbread';
                player.traveled = true;
            }
        }
        data.roundNumber++;
        data.leaders = { gingerbread: null, snowglobe: null };
        data.votes = {};
        data.selections = { gingerbread: [], snowglobe: [] };
        startTimer(data);
    } else throw new Error('That host action is not available now.');
    return { round: { ...round, data } };
}

function play(round: Round, playerId: string, action: unknown): { round: Round; points: number } | null {
    const data = structuredClone(hostData(round));
    const player = data.players.find((item) => item.id === playerId);
    if (data.phase !== 'playing' || !player || typeof action !== 'object' || action === null
        || !('type' in action) || !('target' in action) || typeof action.target !== 'string') return null;
    const target = data.players.find((item) => item.id === action.target && item.room === player.room);
    if (!target) return null;
    if (action.type === 'vote' && data.settings.leadership === 'vote') {
        data.votes[playerId] = target.id;
        const members = data.players.filter((item) => item.room === player.room);
        const count = members.filter((item) => data.votes[item.id] === target.id).length;
        if (count > members.length / 2 && data.leaders[player.room] !== target.id) {
            data.leaders[player.room] = target.id;
            data.selections[player.room] = [];
            target.led = true;
        }
    } else if (action.type === 'select' && data.leaders[player.room] === playerId && data.roundNumber < data.settings.rounds) {
        const selected = data.selections[player.room];
        if (selected.includes(target.id)) data.selections[player.room] = selected.filter((id) => id !== target.id);
        else if (selected.length < data.settings.exchange) selected.push(target.id);
        else return null;
    } else return null;
    return { round: { ...round, data }, points: 0 };
}

function nameOf(id: string, players: readonly Player[] | undefined): string {
    return players?.find((player) => player.id === id)?.name ?? 'Unknown player';
}

function Countdown({ deadline, offset = 0 }: { deadline: number | null; offset?: number }): React.ReactNode {
    const [now, setNow] = useState(Date.now);
    useEffect(() => {
        const timer = window.setInterval(() => { setNow(Date.now()); }, 1000);
        return () => { clearInterval(timer); };
    }, []);
    if (deadline === null) return <p>No timer. The host advances the game.</p>;
    const seconds = Math.max(0, Math.ceil((deadline + offset - now) / 1000));
    return <p>Timer: {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}{seconds === 0 && ' — waiting for host'}</p>;
}

export function HolidayRoomsCard({ card, colorOnly = false }: { card: Card; colorOnly?: boolean }): React.ReactNode {
    const festive = card.team === 'festive';
    return <article className={`holiday-role-card holiday-role-card--${card.team}`} aria-label={colorOnly ? 'Shared team color' : 'Role card'}>
        <div className="holiday-role-card__frame">
            <p className="holiday-role-card__eyebrow">Christmas Kaboom · {colorOnly ? 'Team color' : 'Role card'}</p>
            <svg className="holiday-role-card__emblem" viewBox="0 0 100 100" aria-hidden="true" focusable="false">
                <circle cx="50" cy="50" r="44" fill="var(--cream)" stroke="var(--ink)" strokeWidth="4" />
                {festive
                    ? <path d="M50 16 L27 51 H37 L22 70 H44 V82 H56 V70 H78 L63 51 H73 Z" fill="var(--pine)" stroke="var(--ink)" strokeWidth="4" strokeLinejoin="round" />
                    : <path d="M50 18 L57 38 L78 32 L66 50 L82 64 L60 64 L50 84 L40 64 L18 64 L34 50 L22 32 L43 38 Z" fill="var(--candy)" stroke="var(--ink)" strokeWidth="4" strokeLinejoin="round" />}
            </svg>
            <p className="holiday-role-card__team">{teamNames[card.team]} team</p>
            {colorOnly ? <p className="holiday-role-card__color">Color only</p> : <>
                <h4>{card.name}</h4>
                <div className="holiday-role-card__details">
                    <p><strong>Team objective</strong><br />{festive ? 'Santa and the Holiday Spoiler finish in different rooms.' : 'Santa and the Holiday Spoiler finish in the same room.'}</p>
                    {card.goal && <p><strong>Bonus point</strong><br />{goalDescriptions[card.goal]}</p>}
                </div>
            </>}
        </div>
    </article>;
}

function RoomsPlayer({ round, playerId, players, send, hostClockOffset }: PlayerGameProps): React.ReactNode {
    const raw = round.data;
    const [show, setShow] = useState<'role' | 'color' | null>(null);
    if (typeof raw !== 'object' || raw === null || !('kind' in raw) || raw.kind !== 'player') throw new Error('Invalid Christmas Kaboom player state.');
    const data = raw as PlayerData;
    if (data.phase === 'setup') return <p>The host is setting up the game. Your secret card will appear when it starts.</p>;
    if (!data.self) return <p>You joined after this game started. Please wait for the next game.</p>;
    const self = data.self;
    if (show && data.phase === 'playing') return <div className="holiday-role-share">
        <HolidayRoomsCard card={self.card} colorOnly={show === 'color'} />
        <button onClick={() => { setShow(null); }}>Hide card</button>
    </div>;
    return <>
        <p><strong>{roomNames[self.room]}</strong> · Round {data.roundNumber} of {data.settings.rounds}</p>
        {data.phase === 'playing' && <Countdown deadline={data.deadline} offset={hostClockOffset ?? 0} />}
        <h3>Your private card</h3>
        <HolidayRoomsCard card={self.card} />
        {data.phase === 'playing' && <>
            <p>Share setting: {data.settings.sharing === 'both' ? 'color or role' : data.settings.sharing === 'none' ? 'no card sharing' : `${data.settings.sharing} only`}. You may still talk and bluff.</p>
            <div className="game-actions">
                {(data.settings.sharing === 'both' || data.settings.sharing === 'color') && <button className="secondary" onClick={() => { setShow(show === 'color' ? null : 'color'); }}>Show / hide color</button>}
                {(data.settings.sharing === 'both' || data.settings.sharing === 'role') && <button className="secondary" onClick={() => { setShow(show === 'role' ? null : 'role'); }}>Show / hide role</button>}
            </div>
            <h3>In your room</h3>
            <p>Leader: {data.leader ? nameOf(data.leader, players) : 'Not chosen yet'}</p>
            {data.settings.leadership === 'vote' && <p>Vote for a leader. A strict majority of your room is needed; you can change your vote.</p>}
            {data.settings.leadership === 'host' && <p>The host names your room leader.</p>}
            {data.leader === playerId && data.roundNumber < data.settings.rounds && <p>Choose {data.settings.exchange} traveler(s), including yourself if you wish. Tap again to undo.</p>}
            <div className="choices">{data.roomPlayers.map((id) => <div key={id}>
                <strong>{nameOf(id, players)}</strong>{' '}
                {data.settings.leadership === 'vote' && <button className="secondary" onClick={() => { send({ type: 'vote', target: id }); }}>{data.vote === id ? 'Your vote' : 'Vote'}</button>}{' '}
                {data.leader === playerId && data.roundNumber < data.settings.rounds && <button className="secondary" onClick={() => { send({ type: 'select', target: id }); }}>{data.selected.includes(id) ? 'Selected' : 'Select traveler'}</button>}
            </div>)}</div>
        </>}
        {data.phase === 'finished' && <><h3>Game over: {data.winners && teamNames[data.winners]} wins!</h3>
            <p>Winning players share first place; the other players share the next rank. Special goals are for bragging rights.</p>
            {data.results?.map((player) => <p key={player.id}>{nameOf(player.id, players)}: {player.card.name}, {roomNames[player.room]}</p>)}</>}
    </>;
}

export function HolidayRoomsHost({ round, players, send }: { round: Round; players: readonly Player[]; send: (action: unknown) => void }): React.ReactNode {
    const data = hostData(round);
    const [settings, setSettings] = useState(data.settings);
    return <>
        {data.phase === 'setup' ? <>
            <HolidayRoomsArt />
            <p>Roles and rooms are randomized for {data.players.length} players. Roughly half receive unique roles. The host does not play.</p>
            <p>Players meet in person. Santa’s team wants Santa and the Holiday Spoiler apart; the Spoiler’s team wants them together at the end. Special roles have personal goals.</p>
            <fieldset><legend>Game setup</legend>
                <label>Rounds (1–5) <input type="number" min="1" max="5" value={settings.rounds} onChange={(event) => { setSettings({ ...settings, rounds: Number(event.target.value) }); }} /></label>
                <label>Minutes per round (0 for no timer) <input type="number" min="0" max="30" value={settings.minutes} onChange={(event) => { setSettings({ ...settings, minutes: Number(event.target.value) }); }} /></label>
                <label>Travelers exchanged each round <input type="number" min="1" max={Math.floor(data.players.length / 2)} value={settings.exchange} onChange={(event) => { setSettings({ ...settings, exchange: Number(event.target.value) }); }} /></label>
                <label>Card sharing <select value={settings.sharing} onChange={(event) => { setSettings({ ...settings, sharing: event.target.value as Sharing }); }}>
                    <option value="both">Color or full role</option><option value="color">Color only</option><option value="role">Full role only</option><option value="none">No card sharing</option>
                </select></label>
                <label>Leaders <select value={settings.leadership} onChange={(event) => { setSettings({ ...settings, leadership: event.target.value as Leadership }); }}>
                    <option value="vote">Players vote</option><option value="host">Host names leaders</option>
                </select></label>
            </fieldset>
            <button onClick={() => { send({ type: 'start', settings }); }}>Deal cards and start</button>
        </> : <>
            <p>Round {data.roundNumber} of {data.settings.rounds}. Players should move to their assigned physical room.</p>
            {data.phase === 'playing' && <Countdown deadline={data.deadline} />}
            {rooms.map((room) => <div key={room}><h3>{roomNames[room]}</h3>
                <p>Leader: {data.leaders[room] ? nameOf(data.leaders[room], players) : 'Not chosen'}. Travelers selected: {data.selections[room].length} / {data.settings.exchange}.</p>
                {data.players.filter((player) => player.room === room).map((player) => <p key={player.id}>
                    {nameOf(player.id, players)}{data.phase === 'finished' && ` — ${player.card.name}`}
                    {data.phase === 'playing' && data.settings.leadership === 'host' && <> <button className="secondary" onClick={() => { send({ type: 'leader', playerId: player.id }); }}>Name leader</button></>}
                </p>)}
            </div>)}
            {data.phase === 'playing' ? <>
                <p>{data.roundNumber === data.settings.rounds ? 'Finish when discussion is over; there is no exchange after the final round.' : 'When both leaders have chosen travelers, advance to exchange them and start the next round.'} The timer is advisory; only you advance the game.</p>
                <button onClick={() => { send({ type: 'advance' }); }}>{data.roundNumber === data.settings.rounds ? 'Reveal results and award points' : 'Exchange travelers and start next round'}</button>
            </> : <p><strong>{data.winners && teamNames[data.winners]} wins!</strong> Points have been awarded.</p>}
        </>}
    </>;
}

export const holidayRooms: GamePlugin = {
    instructions: 'Discuss and bluff in your assigned room. Choose a leader and exchange travelers; Santa’s team wants Santa and the Spoiler apart, while the Spoiler’s team wants them together.',
    id: 'holiday-rooms',
    name: 'Christmas Kaboom',
    manualOnly: true,
    createRound,
    addPlayer: (round) => round,
    playerRound,
    play,
    PlayerView: RoomsPlayer
};
