import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import type { RootState } from '@/store/store';
import { games, getGame, randomGame } from '@/tournament/games';
import { LobbyConnection } from '@/tournament/network';
import { clearLobby, setError, setLobby, setStatus, setTournament } from '@/tournament/slice';
import { getIdentity, loadScores, saveName, saveScores, saveScoresIfChanged } from '@/tournament/storage';
import type { Player, Round, Tournament } from '@/tournament/types';
import GamePreview from '@/components/GamePreview';
import HomeArtwork from '@/components/HomeArtwork';
import { avatarName, isAvatarId, type AvatarId } from '@/tournament/avatars';
import { createSelectedTournamentRound, instanceState } from '@/tournament/gameInstances';
import { HolidayRoomsHost, holidayRoomsAdmin } from '@/tournament/holidayRooms';
import NorthPoleLobby from '@/tournament/NorthPoleLobby';
import { lobbyPositions } from '@/tournament/lobbyPhysics';
import { decodeLobbyCommands, encodeLobbyCommands, LobbySimulation, type LobbyCommand } from '@/tournament/lobbyMovement';
import { applyRoundResult, endRoundToLobby, returnToLobby, setGameOrder } from '@/tournament/lobbyLifecycle';
import FighterMatchSetup from '@/tournament/FighterMatchSetup';
import { createFighterMatches, FighterMatchesSummary, isRoundParticipant, waitingRoomPlayers, type FighterMatchSelection } from '@/tournament/fighterMatches';
import { acceptTiebreak, concludeTournament, finalStandings, tiebreakOpponent, tournamentStandings } from '@/tournament/finalPodium';
import { GameBriefing } from '@/tournament/GameEnvironment';
import { beginBriefing, briefingReady, cancelBriefing, markReady } from '@/tournament/briefing';
import FinalPodium from '@/tournament/FinalPodium';
import { assignTournamentTeam } from '@/tournament/teamSetup';
import { gameActionCoalesceKey } from '@/tournament/actionCoalescing';
import { createJeopardy, jeopardyAdmin, jeopardyPlayerAction, jeopardyPlayerState, JeopardyBoard } from '@/tournament/jeopardy';
import { JeopardyHostPanel } from '@/tournament/JeopardyHostPanel';
import { assignJeopardyTeam } from '@/tournament/jeopardyLobby';
import { TeamScoreOverride } from '@/tournament/JeopardyEditors';
import { ChristmasOffPanel, configureChristmasOff } from '@/tournament/christmasOff';

function message(error: unknown): string {
    return error instanceof Error ? error.message : 'Something went wrong.';
}

function ScoreEditor({ player, onSave }: { player: Player; onSave: (id: string, value: number) => void }): React.ReactNode {
    const [value, setValue] = useState(String(player.score));
    return (
        <form className="score-editor" onSubmit={(event) => {
            event.preventDefault();
            const score = Number(value);
            if (value.trim() && Number.isSafeInteger(score)) onSave(player.id, score);
        }}>
            <label className="sr-only" htmlFor={`score-${player.id}`}>Score for {player.name}</label>
            <input id={`score-${player.id}`} type="number" step="1" value={value} onChange={(event) => { setValue(event.target.value); }} required />
            <button type="submit" className="secondary">Save</button>
        </form>
    );
}

export default function Home(): React.ReactNode {
    const dispatch = useDispatch();
    const lobby = useSelector((state: RootState) => state.lobby);
    const [identity, setIdentity] = useState<{ id: string; name: string; avatarId: AvatarId | null } | null>(null);
    const [name, setName] = useState('');
    const [joinMode, setJoinMode] = useState<'standard' | 'jeopardy' | null>(null);
    const [code, setCode] = useState('');
    const [saved, setSaved] = useState<Player[] | null>(null);
    const [restore, setRestore] = useState(true);
    const [busy, setBusy] = useState(false);
    const [previewOpen, setPreviewOpen] = useState(false);
    const [plannedGame, setPlannedGame] = useState(games[0]?.id ?? '');
    const [excludedPlayerIds, setExcludedPlayerIds] = useState<string[]>([]);
    const [hostClockOffset, setHostClockOffset] = useState(0);
    const session = useRef<LobbyConnection | null>(null);
    const tournament = useRef<Tournament | null>(null);
    const peers = useRef(new Map<string, string>());
    const lastHostTime = useRef(0);
    const broadcastTimer = useRef<number | undefined>(undefined);
    const lastBroadcast = useRef(0);
    const lobbySimulation = useRef(new LobbySimulation());
    const pendingRound = useRef<((current: Tournament) => Round) | null>(null);

    useEffect(() => {
        try {
            const current = getIdentity();
            // Browser storage is only available after the static shell has hydrated.
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setIdentity(current);
            setName(current.name);
            setSaved(loadScores());
        } catch (error) {
            setIdentity(null);
            dispatch(setError(`Browser storage is unavailable or invalid: ${message(error)}`));
        }
        return () => {
            const current = session.current;
            if (broadcastTimer.current !== undefined) clearTimeout(broadcastTimer.current);
            session.current = null;
            if (current) void current.close().catch((error: unknown) => { console.error('Unable to close lobby:', error); });
        };
    }, [dispatch]);

    function broadcast(next: Tournament): void {
        const wait = Math.max(0, 50 - (Date.now() - lastBroadcast.current));
        if (wait > 0) {
            broadcastTimer.current ??= window.setTimeout(() => {
                broadcastTimer.current = undefined;
                if (tournament.current) broadcast(tournament.current);
            }, wait);
            return;
        }
        if (broadcastTimer.current !== undefined) clearTimeout(broadcastTimer.current);
        broadcastTimer.current = undefined;
        lastBroadcast.current = Date.now();
        const hostTime = Math.max(Date.now(), lastHostTime.current + 1);
        lastHostTime.current = hostTime;
        const visible = next.jeopardy ? { ...next, jeopardy: jeopardyPlayerState(next.jeopardy) } : next;
        const round = next.round;
        if (!round || !getGame(round.gameId).playerRound) {
            session.current?.broadcast({ type: 'state', tournament: visible, hostTime });
            return;
        }
        session.current?.broadcastToPeers((peerId) => {
            const playerId = peers.current.get(peerId);
            if (!playerId) return undefined;
            const playerRound = getGame(round.gameId).playerRound?.(round, playerId) ?? round;
            return { type: 'state', tournament: { ...visible, round: playerRound }, hostTime };
        });
    }

    function commit(next: Tournament): void {
        const scoresChanged = !next.jeopardy && (!tournament.current || saveScoresIfChanged(tournament.current.players, next.players));
        if (!next.jeopardy && !tournament.current) saveScores(next.players);
        tournament.current = next;
        if (scoresChanged) setSaved(next.players.map((player) => ({ ...player, connected: false })));
        dispatch(setTournament(next));
        broadcast(next);
    }

    useEffect(() => {
        if (lobby.role !== 'host' || !lobby.tournament || lobby.tournament.jeopardy || (lobby.tournament.round && !lobby.tournament.round.participantIds)) return;
        let last = Date.now();
        const timer = window.setInterval(() => {
            const current = tournament.current;
            if (!current || (current.round && !current.round.participantIds)) return;
            const now = Date.now();
            lobbySimulation.current.advance(waitingRoomPlayers(current.players, current.round), (now - last) / 1000);
            last = now;
            const next = { ...current, lobbyPositions: lobbyPositions(lobbySimulation.current.bodies), lobbyTime: now };
            tournament.current = next;
            dispatch(setTournament(next));
            broadcast(next);
        }, 50);
        return () => { clearInterval(timer); lobbySimulation.current.clearInputs(); };
    }, [lobby.role, Boolean(lobby.tournament), lobby.tournament?.round?.id]);

    useEffect(() => {
        if (lobby.role !== 'host' || !lobby.tournament?.round || lobby.tournament.results) return;
        const timer = window.setInterval(() => {
            const current = tournament.current;
            if (!current?.round || current.results) return;
            try {
                const result = getGame(current.round.gameId).tick?.(current.round, Date.now());
                if (!result) return;
                commit(applyRoundResult(current, result, Date.now()));
            } catch (error) {
                clearInterval(timer);
                dispatch(setError(`Game clock stopped: ${message(error)}`));
            }
        }, 50);
        return () => { clearInterval(timer); };
    }, [lobby.role, lobby.tournament?.round?.id, lobby.tournament?.results?.endsAt]);

    useEffect(() => {
        if (lobby.role !== 'host' || !lobby.tournament?.results || !lobby.tournament.round) return;
        const { endsAt } = lobby.tournament.results;
        const roundId = lobby.tournament.round.id;
        const timer = window.setTimeout(() => {
            const current = tournament.current;
            if (!current) return;
            const next = returnToLobby(current, roundId, endsAt, Date.now(), randomGame().id);
            if (!next) return;
            try { commit(next); } catch (error) { dispatch(setError(message(error))); }
        }, Math.max(0, endsAt - Date.now()));
        return () => { clearTimeout(timer); };
    }, [lobby.role, lobby.tournament?.round?.id, lobby.tournament?.results?.endsAt]);

    function callbacks(role: 'host' | 'player') {
        return {
            onOpen: (peerId: string, playerId?: string, displayName?: string, selectedAvatar?: string): void => {
                if (role === 'player') {
                    dispatch(setStatus('Connected to the host.'));
                    return;
                }
                if (!playerId || !displayName || !tournament.current) return;
                if (selectedAvatar !== undefined && !isAvatarId(selectedAvatar)) {
                    session.current?.disconnect(peerId);
                    dispatch(setError(`${displayName} selected an unknown avatar.`));
                    return;
                }
                if ([...peers.current.values()].includes(playerId)) {
                    session.current?.disconnect(peerId);
                    dispatch(setError(`${displayName} is already connected on another tab or device.`));
                    return;
                }
                peers.current.set(peerId, playerId);
                const current = tournament.current;
                const existing = current.players.find((player) => player.id === playerId);
                const teamId = current.jeopardy ? assignJeopardyTeam(current.players, playerId) : undefined;
                const players = existing
                    ? current.players.map((player) => player.id === playerId ? { ...player, name: displayName, avatarId: selectedAvatar ?? player.avatarId, connected: true, ...(teamId ? { teamId } : {}) } : player)
                    : [...current.players, { id: playerId, name: displayName, avatarId: selectedAvatar ?? null, score: 0, connected: true, ...(teamId ? { teamId } : {}) }];
                try {
                    const round = current.round && !current.round.participantIds && !current.jeopardy
                        ? getGame(current.round.gameId).addPlayer(current.round, playerId) : current.round;
                    const jeopardy = current.jeopardy && teamId
                        ? jeopardyAdmin(current.jeopardy, { type: 'set-player-team', playerId, teamId }) : current.jeopardy;
                    commit({ ...current, players, round, ...(jeopardy ? { jeopardy } : {}) });
                }
                catch (error) {
                    peers.current.delete(peerId);
                    session.current?.disconnect(peerId);
                    dispatch(setError(`Could not save scores: ${message(error)}`));
                }
            },
            onClose: (peerId: string): void => {
                if (role === 'player') {
                    dispatch(setStatus('Disconnected from the host. Leave and join again to reconnect.'));
                    return;
                }
                const playerId = peers.current.get(peerId);
                peers.current.delete(peerId);
                if (playerId) lobbySimulation.current.remove(playerId);
                const current = tournament.current;
                if (playerId && current) {
                    try {
                        const next = { ...current, players: current.players.map((player) => player.id === playerId ? { ...player, connected: false } : player),
                            ...(current.finalPodium ? { finalPodium: { ...current.finalPodium, id: crypto.randomUUID(), accepted: [] } } : {}) };
                        if (briefingReady(next)) startBriefedRound(next); else commit(next);
                    }
                    catch (error) { dispatch(setError(`Could not save scores: ${message(error)}`)); }
                }
            },
            onData: (peerId: string, data: unknown): void => {
                if (typeof data !== 'object' || data === null || !('type' in data)) throw new Error('Invalid game message.');
                if (role === 'player' && data.type === 'state' && 'tournament' in data) {
                    const value = data.tournament;
                    if (typeof value !== 'object' || value === null || !('players' in value) || !Array.isArray(value.players)
                        || !('gameId' in value) || typeof value.gameId !== 'string' || !('round' in value)) throw new Error('Invalid tournament state from host.');
                    if (!('hostTime' in data) || typeof data.hostTime !== 'number' || !Number.isFinite(data.hostTime)) throw new Error('Invalid host clock.');
                    if (data.hostTime <= lastHostTime.current) return;
                    lastHostTime.current = data.hostTime;
                    setHostClockOffset(Date.now() - data.hostTime);
                    dispatch(setTournament(value as Tournament));
                } else if (role === 'host' && data.type === 'lobby-inputs' && 'batch' in data) {
                    const playerId = peers.current.get(peerId);
                    if (playerId && tournament.current && !tournament.current.jeopardy && !isRoundParticipant(tournament.current.round, playerId)) {
                        const commands = decodeLobbyCommands(data.batch);
                        try {
                            if (!commands) throw new Error('Invalid lobby movement inputs.');
                            lobbySimulation.current.enqueue(playerId, commands);
                        } catch (error) {
                            session.current?.disconnect(peerId);
                            dispatch(setError(message(error)));
                        }
                    }
                } else if (role === 'host' && data.type === 'jeopardy-action' && 'action' in data) {
                    const current = tournament.current, playerId = peers.current.get(peerId);
                    if (!current?.jeopardy || !playerId || current.round || current.briefing) return;
                    try { commit({ ...current, jeopardy: jeopardyPlayerAction(current.jeopardy, playerId, data.action) }); }
                    catch (error) { dispatch(setError(message(error))); }
                } else if (role === 'host' && data.type === 'ready') {
                    const current = tournament.current, playerId = peers.current.get(peerId);
                    if (!current || !playerId) return;
                    const next = markReady(current, playerId);
                    if (next === current) return;
                    try { if (briefingReady(next)) startBriefedRound(next); else commit(next); }
                    catch (error) { dispatch(setError(message(error))); }
                } else if (role === 'host' && data.type === 'fight-request' && 'podiumId' in data && typeof data.podiumId === 'string') {
                    const current = tournament.current, playerId = peers.current.get(peerId);
                    if (!current || !playerId) return;
                    try {
                        const next = acceptTiebreak(current, playerId, data.podiumId, (ids, teams) => getGame('festive-fighters').createRound(ids, teams));
                        if (next !== current) commit(next);
                    } catch (error) { dispatch(setError(`Could not start tiebreak: ${message(error)}`)); }
                } else if (role === 'host' && data.type === 'action' && 'roundId' in data && 'action' in data) {
                    const current = tournament.current;
                    const playerId = peers.current.get(peerId);
                    if (!current?.round || current.results || !playerId || data.roundId !== current.round.id
                        || !isRoundParticipant(current.round, playerId)) return;
                    const result = getGame(current.round.gameId).play(current.round, playerId, data.action);
                    if (!result) return;
                    commit(applyRoundResult(current, result, Date.now()));
                }
            },
            onError: (error: string): void => { dispatch(setError(error)); }
        };
    }

    async function host(mode: 'standard' | 'jeopardy'): Promise<void> {
        setBusy(true);
        dispatch(setError(''));
        let connection: LobbyConnection | null = null;
        try {
            const initial: Tournament = { players: mode === 'standard' && restore && saved ? saved : [], gameId: randomGame().id, round: null,
                ...(mode === 'jeopardy' ? { jeopardy: createJeopardy() } : {}) };
            lastHostTime.current = 0;
            connection = await LobbyConnection.host(callbacks('host'));
            if (!initial.jeopardy) saveScores(initial.players);
            session.current = connection;
            tournament.current = initial;
            peers.current.clear();
            lobbySimulation.current = new LobbySimulation();
            if (!initial.jeopardy) setSaved(initial.players);
            dispatch(setLobby({ role: 'host', code: connection.code }));
            dispatch(setStatus('Lobby is open. Keep this page open while everyone plays.'));
            dispatch(setTournament(initial));
        } catch (error) {
            if (connection) await connection.close().catch((closeError: unknown) => { console.error('Unable to close lobby:', closeError); });
            dispatch(setError(message(error)));
        } finally { setBusy(false); }
    }

    async function join(event: React.SubmitEvent<HTMLFormElement>): Promise<void> {
        event.preventDefault();
        const cleanName = name.trim();
        const cleanCode = code.trim().toUpperCase();
        if (!identity || !cleanName || cleanName.length > 40 || !/^[A-Z2-9]{8}$/.test(cleanCode)) {
            dispatch(setError('Enter your name and the eight-character lobby code.'));
            return;
        }
        setBusy(true);
        dispatch(setError(''));
        try {
            saveName(cleanName);
            lastHostTime.current = 0;
            const connection = await LobbyConnection.join(cleanCode, identity.id, cleanName, joinMode === 'jeopardy' ? null : identity.avatarId ?? 'graham', callbacks('player'));
            session.current = connection;
            dispatch(setLobby({ role: 'player', code: cleanCode }));
            dispatch(setStatus('Connecting to the host…'));
        } catch (error) { dispatch(setError(message(error))); }
        finally { setBusy(false); }
    }

    async function leave(): Promise<void> {
        setBusy(true);
        const connection = session.current;
        session.current = null;
        tournament.current = null;
        peers.current.clear();
        pendingRound.current = null;
        setExcludedPlayerIds([]);
        try {
            if (connection) await connection.close();
            dispatch(clearLobby());
        } catch (error) {
            dispatch(clearLobby());
            dispatch(setError(`The lobby was closed locally, but the server could not be reached: ${message(error)}`));
        } finally { setBusy(false); }
    }

    function startBriefedRound(current: Tournament): void {
        const build = pendingRound.current;
        pendingRound.current = null;
        try {
            if (!build) throw new Error('The game is no longer ready to start.');
            commit({ ...cancelBriefing(current), round: build(current) });
        } catch (error) {
            commit(cancelBriefing(current));
            dispatch(setError(message(error)));
        }
    }

    function openBriefing(current: Tournament, playerIds: string[], build: (current: Tournament) => Round): void {
        pendingRound.current = build;
        commit(beginBriefing(current, current.gameId, playerIds));
    }

    function cancelGameBriefing(): void {
        const current = tournament.current;
        if (!current?.briefing) return;
        pendingRound.current = null;
        commit(cancelBriefing(current));
    }

    function buildRound(current: Tournament, playerIds: string[]): Round {
        return createSelectedTournamentRound(getGame(current.gameId), current.players, playerIds);
    }

    function startRound(): void {
        const current = tournament.current;
        if (!current || current.round || current.finalPodium || current.briefing) return;
        try {
            if (current.jeopardy?.selectedClueId) throw new Error('Finish the selected Jeopardy question before starting a mini-game.');
            const playerIds = current.players.filter((player) => player.connected && !excludedPlayerIds.includes(player.id)).map((player) => player.id);
            const build = (latest: Tournament): Round => buildRound(latest, playerIds);
            build(current);
            openBriefing(current, playerIds, build);
            dispatch(setError(''));
        } catch (error) { dispatch(setError(message(error))); }
    }

    function startFighterMatches(matches: FighterMatchSelection[]): void {
        const current = tournament.current;
        if (!current || current.round || current.finalPodium || current.briefing || current.gameId !== 'festive-fighters') return;
        try {
            if (current.jeopardy?.selectedClueId) throw new Error('Finish the selected Jeopardy question before starting fighter matches.');
            const game = getGame(current.gameId);
            const playerIds = createFighterMatches(game, current.players, matches).participantIds ?? [];
            openBriefing(current, playerIds, (latest) => createFighterMatches(game, latest.players, matches));
            dispatch(setError(''));
        } catch (error) { dispatch(setError(message(error))); }
    }

    function endRound(): void {
        const current = tournament.current;
        if (current?.briefing) {
            cancelGameBriefing();
            return;
        }
        if (!current?.round) return;
        try {
            commit(endRoundToLobby(current, randomGame().id));
        }
        catch (error) { dispatch(setError(message(error))); }
    }

    function shuffleGame(): void {
        const current = tournament.current;
        if (!current || current.round || current.finalPodium || current.briefing || current.gameOrder?.length) return;
        try { commit({ ...current, gameId: randomGame(current.gameId).id }); }
        catch (error) { dispatch(setError(message(error))); }
    }

    function selectGame(gameId: string): void {
        const current = tournament.current;
        if (!current || current.round || current.finalPodium || current.briefing || current.gameOrder?.length) return;
        try {
            getGame(gameId);
            commit({ ...current, gameId });
        } catch (error) { dispatch(setError(message(error))); }
    }

    function updateGameOrder(order: string[]): void {
        const current = tournament.current;
        if (!current || current.round || current.finalPodium || current.briefing) return;
        try {
            order.forEach((id) => { getGame(id); });
            commit(setGameOrder(current, order));
        } catch (error) { dispatch(setError(message(error))); }
    }

    function roomsAdmin(action: unknown): void {
        const current = tournament.current;
        if (current?.round?.gameId !== 'holiday-rooms' || current.results) return;
        try {
            const result = holidayRoomsAdmin(current.round, action);
            commit(applyRoundResult(current, result, Date.now()));
            dispatch(setError(''));
        } catch (error) { dispatch(setError(message(error))); }
    }

    function updateJeopardy(action: unknown): void {
        const current = tournament.current;
        const scoreOverride = typeof action === 'object' && action !== null && 'type' in action && action.type === 'override-team-score';
        if (!current?.jeopardy || ((current.round || current.briefing) && !scoreOverride)) return;
        try { commit({ ...current, jeopardy: jeopardyAdmin(current.jeopardy, action) }); }
        catch (error) { dispatch(setError(message(error))); }
    }

    function startChristmasOff(chooserId: string, otherIds: string[], gameId: string): void {
        const current = tournament.current;
        if (!current?.jeopardy?.christmasOff || current.round || current.briefing) return;
        try {
            const value = configureChristmasOff(current.jeopardy.christmasOff, current.players, chooserId, otherIds, gameId, games, current.jeopardy.teams, current.jeopardy.playerTeams);
            commit({ ...current, jeopardy: jeopardyAdmin(current.jeopardy, { type: 'christmas-off-configure', value }) });
            dispatch(setError(''));
        } catch (error) { dispatch(setError(message(error))); }
    }

    function sendJeopardyAction(action: unknown): void {
        try { session.current?.send('host', { type: 'jeopardy-action', action }); }
        catch (error) { dispatch(setError(message(error))); }
    }

    function overrideScore(id: string, score: number): void {
        const current = tournament.current;
        if (!current || current.round || current.finalPodium) return;
        try { commit({ ...current, players: current.players.map((player) => player.id === id ? { ...player, score } : player) }); }
        catch (error) { dispatch(setError(`Could not save scores: ${message(error)}`)); }
    }

    function assignTeam(id: string, teamId: string): void {
        const current = tournament.current;
        if (!current || current.round || current.finalPodium) return;
        try {
            const players = assignTournamentTeam(current.players, id, teamId);
            if (players !== current.players) commit({ ...current, players });
            dispatch(setError(''));
        } catch (error) { dispatch(setError(`Could not save teams: ${message(error)}`)); }
    }

    function sendAction(action: unknown): void {
        try {
            if (!lobby.tournament?.round || !session.current) return;
            const round = lobby.tournament.round;
            session.current.send('host', { type: 'action', roundId: round.id, action }, gameActionCoalesceKey(round, action));
        } catch (error) { dispatch(setError(message(error))); }
    }

    function sendReady(): void {
        try { session.current?.send('host', { type: 'ready' }); } catch (error) { dispatch(setError(message(error))); }
    }

    function sendLobbyInput(commands: readonly LobbyCommand[]): void {
        try {
            if (identity && !isRoundParticipant(lobby.tournament?.round ?? null, identity.id) && session.current && lobby.role === 'player') {
                session.current.send('host', { type: 'lobby-inputs', batch: encodeLobbyCommands(commands) });
            }
        } catch (error) { dispatch(setError(message(error))); }
    }

    function conclude(): void {
        const current = tournament.current;
        if (!current) return;
        try {
            const next = concludeTournament(current);
            if (next !== current) commit(next);
        } catch (error) { dispatch(setError(message(error))); }
    }

    function requestFight(): void {
        try {
            if (lobby.role === 'player' && session.current && lobby.tournament?.finalPodium)
                session.current.send('host', { type: 'fight-request', podiumId: lobby.tournament.finalPodium.id });
        } catch (error) { dispatch(setError(message(error))); }
    }

    const state = lobby.tournament;
    const game = state ? games.find((item) => item.id === state.gameId) : undefined;
    const PlayerView = game?.PlayerView;
    const localPlayer = state?.players.find((player) => player.id === identity?.id);
    const inRound = identity ? isRoundParticipant(state?.round ?? null, identity.id) : false;
    const waitingPlayers = state ? waitingRoomPlayers(state.players, state.round) : [];
    const teamGroups = new Map<string, Player[]>();
    for (const player of state?.players ?? []) {
        const id = player.teamId ?? player.id;
        teamGroups.set(id, [...(teamGroups.get(id) ?? []), player]);
    }
    const standings = tournamentStandings(state?.players ?? []);
    const opponent = state && identity ? tiebreakOpponent(state, identity.id) : undefined;
    const ownStanding = state && identity && state.finalPodium
        ? finalStandings(state).find((standing) => standing.members.some((player) => player.id === identity.id)) : undefined;
    const opposingStanding = state && opponent && state.finalPodium
        ? finalStandings(state).find((standing) => standing.members.some((player) => player.id === opponent.id)) : undefined;
    return (
        <main className="app">
            <div className="home-backdrop" aria-hidden="true" style={{ backgroundImage: `radial-gradient(ellipse at 87% 14%, rgba(255, 222, 164, .3), transparent 28%), url("${import.meta.env.BASE_URL}art/backdrops.png")` }} />
            <header className="header">
                <div className="header-copy">
                    <p className="eyebrow">A LITTLE FRIENDLY COMPETITION</p>
                    <h1>Crazy Mini<br />{' '}Christmas</h1>
                    <p>Bring your favorite people together, one game at a time.</p>
                </div>
                <HomeArtwork />
            </header>
            {!previewOpen && lobby.error && <div className="notice error" role="alert">{lobby.error}</div>}
            {previewOpen ? <GamePreview onExit={() => { setPreviewOpen(false); }} /> : !lobby.role ? (
                <div className="landing-grid">
                    <section className="card try-card">
                        <div>
                            <span className="badge green">NO LOBBY NEEDED</span>
                            <h2>Try a game locally</h2>
                            <p>Test any registered game on this device without a server or other players.</p>
                        </div>
                        <button className="secondary" onClick={() => { setPreviewOpen(true); }}>Try games</button>
                    </section>
                    <section className="card join-card">
                        <span className="badge">TEAM PAIRS</span>
                        <h2>Join a lobby</h2>
                        <p>Play mini-games with the usual paired-team tournament scoring.</p>
                        <button disabled={busy} onClick={() => { setJoinMode('standard'); }}>Join lobby</button>
                        <details>
                            <summary>Host a standard lobby</summary>
                            {saved && <fieldset><legend>Previous scores found</legend>
                                <label><input type="radio" name="scores" checked={restore} onChange={() => { setRestore(true); }} /> Restore saved scores</label>
                                <label><input type="radio" name="scores" checked={!restore} onChange={() => { setRestore(false); }} /> Start fresh</label>
                            </fieldset>}
                            <button disabled={busy || !identity} onClick={() => void host('standard')}>Create standard lobby</button>
                            <p className="hint">Keep the host page open. Standard scores stay in this browser.</p>
                        </details>
                    </section>
                    <section className="card join-card">
                        <span className="badge green">FOUR COLOR TEAMS</span>
                        <h2>Join a Jeopardy lobby</h2>
                        <p>Enter your name and let us assign your team. No character selection needed.</p>
                        <button disabled={busy} onClick={() => { setJoinMode('jeopardy'); }}>Join Jeopardy lobby</button>
                        <details>
                            <summary>Host a Jeopardy lobby</summary>
                            <button disabled={busy || !identity} onClick={() => void host('jeopardy')}>Create Jeopardy lobby</button>
                            <p className="hint">The host controls questions, answers, and scores. Keep this page open.</p>
                        </details>
                    </section>
                    {joinMode && <section className="card join-card">
                        <h2>Join {joinMode === 'jeopardy' ? 'Jeopardy' : 'standard'} lobby</h2>
                        <p>Ask your host for the lobby code, then enter your name.</p>
                        <form onSubmit={(event) => void join(event)} className="join-form">
                            <label htmlFor="name">Your display name</label>
                            <input id="name" autoComplete="nickname" maxLength={40} value={name} onChange={(event) => { setName(event.target.value); }} required />
                            <label htmlFor="code">Lobby code</label>
                            <input id="code" autoCapitalize="characters" autoComplete="off" maxLength={8} value={code} onChange={(event) => { setCode(event.target.value.toUpperCase()); }} required />
                            <button disabled={busy || !identity}>Join {joinMode === 'jeopardy' ? 'Jeopardy' : 'standard'} lobby</button>
                        </form>
                    </section>}
                </div>
            ) : (
                <>
                    <section className="lobby-bar card">
                        <div><span className="eyebrow">LOBBY CODE</span><strong className="code">{lobby.code}</strong><p aria-live="polite">{lobby.status}</p></div>
                        <button className="secondary" disabled={busy} onClick={() => void leave()}>{lobby.role === 'host' ? 'Close lobby' : 'Leave lobby'}</button>
                    </section>
                    {state?.jeopardy && <>
                        <section className="card" aria-label="Jeopardy team scoreboard">
                            <h2>Team scores</h2>
                            <div className="landing-grid">{state.jeopardy.teams.map((team) => <section key={team.id} aria-label={`${team.name} team`} style={{ borderInlineStart: `0.5rem solid ${team.id}`, paddingInlineStart: '1rem' }}>
                                <h3>{team.name} <span>({team.id})</span></h3>
                                <strong>{team.score}</strong>
                                <ul>{state.players.filter((player) => player.teamId === team.id).map((player) => <li key={player.id}>{player.name}{!player.connected ? ' (offline)' : ''}</li>)}</ul>
                            </section>)}</div>
                        </section>
                        {state.jeopardy.christmasOff && state.jeopardy.christmasOff.phase !== 'complete' && <section className="jeopardy christmas-off-overlay" role="dialog" aria-modal="true" aria-label="Christmas off announcement">
                            <ChristmasOffPanel key={state.jeopardy.christmasOff.clueId} state={state.jeopardy.christmasOff}
                                players={state.players} games={games} teams={state.jeopardy.teams} playerTeams={state.jeopardy.playerTeams} isHost={lobby.role === 'host'} onStart={startChristmasOff}
                                onComplete={(winnerId) => { updateJeopardy({ type: 'christmas-off-complete', winnerId }); }}
                                onCancel={() => { updateJeopardy({ type: 'christmas-off-cancel' }); }} />
                            {lobby.role === 'host' && <details>
                                <summary>Override team scores</summary>
                                {state.jeopardy.teams.map((team) => <TeamScoreOverride key={`${team.id}:${team.score}`} team={team} onAction={updateJeopardy} />)}
                            </details>}
                        </section>}
                        {lobby.role === 'host'
                            ? <JeopardyHostPanel state={state.jeopardy} players={state.players} onAction={updateJeopardy} onRecall={endRound} roundActive={Boolean(state.round || state.briefing)} />
                            : !state.round && !state.briefing && <JeopardyBoard state={state.jeopardy} players={state.players} isHost={false} onAction={sendJeopardyAction} {...(identity ? { playerId: identity.id } : {})} />}
                    </>}
                    {state && !state.jeopardy && (!state.round || Boolean(state.finalPodium) || (state.round.participantIds && (lobby.role === 'host' || !inRound))) && <NorthPoleLobby players={waitingPlayers} scorePlayers={state.players} positions={state.lobbyPositions ?? {}} snapshotTime={state.lobbyTime}
                        {...(lobby.role === 'player' && localPlayer?.connected && identity && !inRound ? { playerId: identity.id } : {})} send={sendLobbyInput}
                        {...(state.finalPodium ? { podium: <FinalPodium standings={finalStandings(state)} /> } : {})}
                        {...(opponent && identity && state.finalPodium ? { fightOffer: {
                            opponentName: opposingStanding?.members.map((player) => player.name).join(' & ') ?? opponent.name,
                            accepted: ownStanding?.members.some((player) => state.finalPodium!.accepted.includes(player.id)) ?? false,
                            onAccept: requestFight
                        } } : {})}>
                        {state.finalPodium && state.round && PlayerView && <>
                            <h2>Tiebreak fight</h2>
                            <PlayerView key={state.round.id} round={state.round} playerId={lobby.role === 'player' ? identity?.id ?? '' : ''} players={state.players}
                                send={sendAction} hostClockOffset={hostClockOffset} tiebreak {...(localPlayer ? { player: localPlayer } : {})} />
                            {lobby.role === 'host' && !state.results && <button type="button" className="secondary" onClick={endRound}>End tiebreak without points</button>}
                        </>}
                    </NorthPoleLobby>}
                    {state?.results && <section className="card" role="status">
                        <span className="badge green">GAME RESULTS</span><h2>{game?.name} results</h2>
                        <p>{state.finalPodium ? 'The final podium will update after the fight. A drawn tiebreak awards no points.' : state.jeopardy
                            ? 'Returning everyone to the Jeopardy board in 10 seconds. Scores have been updated.'
                            : 'Returning everyone to the waiting room in 10 seconds. Scores have been updated.'}</p>
                        {(state.results.instances ?? [state.results.placements]).map((placements, instance) => <div key={instance}>
                            {state.results?.instances && <h3>Instance {instance + 1}</h3>}
                            <ol>{placements.map((tie, index) => <li key={index}>{tie.map((competitor) =>
                                competitor.map((id) => state.players.find((player) => player.id === id)?.name ?? 'Player').join(' & ')).join(' · tied with ')}</li>)}</ol>
                        </div>)}
                    </section>}
                    {!state?.finalPodium && <div className="landing-grid">
                        {(!state?.jeopardy || lobby.role === 'host' || !!state?.round || !!state?.briefing) && <section className="card">
                            <span className="badge">{state?.round ? 'GAME IN PROGRESS' : 'UP NEXT'}</span>
                            <h2>{game?.name ?? 'Waiting for the host'}</h2>
                            {game && <p><strong>{game.mode ?? 'Free-for-all'}</strong></p>}
                            {state?.round ? <>
                                {lobby.role === 'player' && PlayerView && identity && inRound && <PlayerView key={state.round.id} round={state.round} playerId={identity.id} players={state.players} send={sendAction} hostClockOffset={hostClockOffset} {...(localPlayer ? { player: localPlayer } : {})} />}
                                {lobby.role === 'player' && !inRound && <p>{state.jeopardy ? 'You are waiting for the current game to finish.' : 'You are not participating in these matches. You can keep moving in the waiting room.'}</p>}
                                {lobby.role === 'host' && <>{game?.id === 'holiday-rooms'
                                    ? <HolidayRoomsHost round={state.round} players={state.players} send={roomsAdmin} />
                                    : <><p>Players are playing on their devices. End the game when everyone is ready.</p>
                                        {instanceState(state.round)?.instances.map((instance, index) => <section key={instance.round.id}>
                                            <h3>Instance {index + 1}</h3>
                                            <p>{instance.playerIds.length} players · {instance.placements ? 'Finished' : 'Playing'}</p>
                                            {game?.id === 'festive-fighters' && <FighterMatchesSummary round={instance.round} players={state.players} />}
                                        </section>)}
                                        {game?.id === 'festive-fighters' && !instanceState(state.round) && <FighterMatchesSummary round={state.round} players={state.players} />}</>}
                                    {!state.results && <button onClick={endRound}>End game and recall without points</button>}</>}
                            </> : state?.briefing && game ? <>
                                <GameBriefing name={game.name} {...(game.instructions ? { instructions: game.instructions } : {})} total={state.briefing.playerIds.length}
                                    readyCount={state.briefing.ready.length}
                                    {...(lobby.role === 'player' && identity && state.briefing.playerIds.includes(identity.id)
                                        ? { ready: state.briefing.ready.includes(identity.id), onReady: sendReady } : {})} />
                                {lobby.role === 'host' && <button className="secondary" onClick={cancelGameBriefing}>Cancel start</button>}
                            </> : lobby.role === 'host' ? <>
                                <p>{state?.gameOrder?.length ? 'Start the next planned game when everyone is ready.' : 'A game is chosen at random from the registered games. Start when everyone is ready.'}</p>
                                <fieldset>
                                    <legend>Players competing</legend>
                                    <p>Select the connected players who will play this game. Others wait in the lobby.</p>
                                    <div className="game-actions">
                                        <button type="button" className="secondary" onClick={() => { setExcludedPlayerIds([]); }}>Select all</button>
                                        <button type="button" className="secondary" onClick={() => { setExcludedPlayerIds((state?.players ?? []).map((player) => player.id)); }}>Select none</button>
                                    </div>
                                    {(state?.players ?? []).filter((player) => player.connected).map((player) => <label key={player.id}>
                                        <input type="checkbox" checked={!excludedPlayerIds.includes(player.id)} onChange={(event) => {
                                            const checked = event.target.checked;
                                            setExcludedPlayerIds((current) => checked ? current.filter((id) => id !== player.id) : [...current, player.id]);
                                        }} /> {player.name}
                                    </label>)}
                                    {!state?.players.some((player) => player.connected) && <p>No connected players.</p>}
                                </fieldset>
                                {game?.id === 'festive-fighters' ? <FighterMatchSetup players={(state?.players ?? []).filter((player) => !excludedPlayerIds.includes(player.id))} start={startFighterMatches} />
                                    : game?.playerCount && <p>{game.name} requires exactly {game.playerCount} connected players. Choose another game if your group is a different size.</p>}
                                <div className="game-actions"><button onClick={startRound}>{game?.id === 'festive-fighters' ? 'Automatically pair selected players and start' : 'Start game'}</button>
                                    {games.length > 1 && <button className="secondary" disabled={Boolean(state?.gameOrder?.length)} onClick={shuffleGame}>Shuffle game</button>}</div>
                                {!state?.jeopardy && <button className="secondary" disabled={!state?.players.length} onClick={conclude}>Conclude tournament</button>}
                                <label htmlFor="game-select">Or choose a game</label>{' '}
                                <select id="game-select" disabled={Boolean(state?.gameOrder?.length)} value={state?.gameId ?? ''} onChange={(event) => { selectGame(event.target.value); }}>
                                    {games.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                                </select>
                                <fieldset>
                                    <legend>Planned game order</legend>
                                    <p>Add games in order, including repeats. Once the list is finished, games are chosen at random again.</p>
                                    <label htmlFor="planned-game">Game to add</label>{' '}
                                    <select id="planned-game" value={plannedGame} onChange={(event) => { setPlannedGame(event.target.value); }}>
                                        {games.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                                    </select>{' '}
                                    <button type="button" className="secondary" onClick={() => { updateGameOrder([...(state?.gameOrder ?? []), plannedGame]); }}>Add to order</button>
                                    <ol>{state?.gameOrder?.map((id, index, order) => <li key={`${index}-${id}`}>
                                        {getGame(id).name}{' '}
                                        <button type="button" className="secondary" disabled={index === 0} aria-label={`Move ${getGame(id).name} at position ${index + 1} up`} onClick={() => {
                                            const next = [...order]; [next[index - 1], next[index]] = [next[index]!, next[index - 1]!]; updateGameOrder(next);
                                        }}>Up</button>{' '}
                                        <button type="button" className="secondary" disabled={index === order.length - 1} aria-label={`Move ${getGame(id).name} at position ${index + 1} down`} onClick={() => {
                                            const next = [...order]; [next[index], next[index + 1]] = [next[index + 1]!, next[index]!]; updateGameOrder(next);
                                        }}>Down</button>{' '}
                                        <button type="button" className="secondary" aria-label={`Remove ${getGame(id).name} at position ${index + 1}`} onClick={() => { updateGameOrder(order.filter((_, position) => position !== index)); }}>Remove</button>
                                    </li>)}</ol>
                                </fieldset>
                            </> : <p>The host will start the next game when everyone is ready.</p>}
                        </section>}
                        {!state?.jeopardy && <section className="card">
                            <span className="badge green">THE LEADERBOARD</span><h2>Scores</h2>
                            <p className="hint">Placements award 6, 5, 4, 3, 2, 1 points; ties share a rank. Festive Fighters winners earn 1 point, losers 0. Individual points add to your tournament team; team-game points count once per team.</p>
                            {lobby.role === 'host' && <p className="hint">Pair players into teams before either team earns points. Each team has two slots; an open slot is filled by a stand-in when the lobby has an odd roster. Stand-ins score the rounded-down average of all players’ individual points. Edit score contributions between games.</p>}
                            {!state?.players.length ? <p>Players will appear here when they connect.</p> :
                                <ol className="leaderboard">{standings.map((team) =>
                                    <li key={team.id}><div><strong>{team.members.map((player) => player.name).join(' & ')}</strong>
                                        {team.members.map((player, index) => <div key={player.id}><span className="hint">Player {index + 1}: {player.name} · {player.score} · {avatarName(player.avatarId)} · {player.connected ? 'Connected' : 'Offline'}</span>
                                            {lobby.role === 'host' && !state.round && <>
                                                <label htmlFor={`team-${player.id}`}> Team for {player.name} </label>
                                                <select id={`team-${player.id}`} value={player.teamId ?? player.id} disabled={team.members.some((member) => member.score !== 0)}
                                                    onChange={(event) => { assignTeam(player.id, event.target.value); }}>
                                                    {[...teamGroups].filter(([id, members]) => id === team.id
                                                        || (members.length === 1 && members.every((member) => member.score === 0)))
                                                        .map(([id, members]) => <option key={id} value={id}>{members.map((member) => member.name).join(' & ')}</option>)}
                                                    {team.members.length > 1 && <option value="">Play solo</option>}
                                                </select>
                                                <ScoreEditor key={`${player.id}:${player.score}`} player={player} onSave={overrideScore} />
                                            </>}
                                        </div>)}</div><strong>{team.score}</strong>
                                        {team.members.length === 1 && <div className="hint">Player 2: {team.standIn
                                            ? `${team.standIn.name} · ${team.standIn.score} average points`
                                            : 'Open slot · assign another player above'}</div>}
                                    </li>)}</ol>}
                        </section>}
                    </div>}
                </>
            )}
            <footer>Made for good company and a little holiday cheer.</footer>
        </main>
    );
}
