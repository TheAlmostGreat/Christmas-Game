import express from 'express';
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { readFileSync } from 'node:fs';

const { deploymentRevision } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const MAX_PLAYERS = 50;
const MAX_MESSAGES = 100;
const MAX_LOBBIES = 100;
const MAX_MAILBOX_BYTES = 128 * 1024;
const LEAVE_RESERVATION_BYTES = 128;
const MAX_ERROR_LENGTH = 1000;
const LOBBY_TTL = 2 * 60 * 1000;
const PLAYER_TTL = 2 * 60 * 1000;

function token() {
  return randomBytes(32).toString('base64url');
}

function equalToken(left, right) {
  if (typeof left !== 'string' || typeof right !== 'string') return false;
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  return a.length === b.length && timingSafeEqual(a, b);
}

function code() {
  return Array.from(randomBytes(8), (byte) => CODE_CHARS[byte % CODE_CHARS.length]).join('');
}

export function createApp({ allowedOrigins = [], now = Date.now } = {}) {
  const app = express();
  const lobbies = new Map();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin && allowedOrigins.includes(origin)) {
      res.set('Access-Control-Allow-Origin', origin);
      res.set('Vary', 'Origin');
      res.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(origin && allowedOrigins.includes(origin) ? 204 : 403);
    next();
  });
  app.use(express.json({ limit: '128kb' }));

  function mailboxFits(messages, message, reservedLeaves = 0) {
    // Reserve both a message slot and bytes for every player who may still leave.
    const bytes = messages.reduce((sum, item) => sum + Buffer.byteLength(JSON.stringify(item)), 0);
    return messages.length + 1 + reservedLeaves <= MAX_MESSAGES
      && bytes + Buffer.byteLength(JSON.stringify(message)) + reservedLeaves * LEAVE_RESERVATION_BYTES <= MAX_MAILBOX_BYTES;
  }

  function removePlayer(lobby, id) {
    if (!lobby.players.delete(id)) return;
    lobby.hostMessages.push({ type: 'leave', from: id });
  }

  function getLobby(req, res, next) {
    const lobby = lobbies.get(req.params.code.toUpperCase());
    if (!lobby || now() - lobby.lastHostPoll > LOBBY_TTL) {
      if (lobby) lobbies.delete(req.params.code.toUpperCase());
      return res.status(404).json({ error: 'Lobby not found or host is offline.' });
    }
    const currentTime = now();
    for (const [id, player] of lobby.players) {
      if (currentTime - player.lastPoll > PLAYER_TTL) removePlayer(lobby, id);
    }
    req.lobby = lobby;
    next();
  }

  function authenticate(req, res, next) {
    const supplied = req.get('authorization')?.replace(/^Bearer /, '');
    const lobby = req.lobby;
    if (equalToken(supplied, lobby.hostToken)) {
      req.peerId = 'host';
      return next();
    }
    const player = [...lobby.players.values()].find((item) => equalToken(supplied, item.token));
    if (!player) return res.status(401).json({ error: 'Invalid lobby credentials.' });
    req.peerId = player.id;
    next();
  }

  app.get('/api/health', (_req, res) => res.json({ ok: true, revision: deploymentRevision }));
  app.post('/api/lobbies', (_req, res) => {
    // Drop abandoned rooms on creation as well as access.
    for (const [key, lobby] of lobbies) {
      if (now() - lobby.lastHostPoll > LOBBY_TTL) lobbies.delete(key);
    }
    if (lobbies.size >= MAX_LOBBIES) return res.status(429).json({ error: 'Too many lobbies. Try again.' });
    let lobbyCode;
    do { lobbyCode = code(); } while (lobbies.has(lobbyCode));
    const hostToken = token();
    lobbies.set(lobbyCode, { hostToken, players: new Map(), hostMessages: [], lastHostPoll: now() });
    res.status(201).json({ code: lobbyCode, token: hostToken });
  });

  app.post('/api/lobbies/:code/players', getLobby, (req, res) => {
    const { playerId, displayName, avatarId } = req.body ?? {};
    if (typeof playerId !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(playerId)
      || typeof displayName !== 'string' || !displayName.trim() || displayName.trim().length > 40
      || (avatarId !== undefined && (typeof avatarId !== 'string' || !/^[a-z0-9-]{1,32}$/.test(avatarId)))) {
      return res.status(400).json({ error: 'A valid player ID, display name and avatar are required.' });
    }
    const lobby = req.lobby;
    if (lobby.players.size >= MAX_PLAYERS) return res.status(429).json({ error: 'This lobby is full.' });
    const id = randomUUID();
    const join = { from: id, type: 'join', playerId, displayName: displayName.trim(), ...(avatarId !== undefined && { avatarId }) };
    if (!mailboxFits(lobby.hostMessages, join, lobby.players.size + 1)) {
      return res.status(429).json({ error: 'Host is busy. Try again.' });
    }
    const playerToken = token();
    lobby.players.set(id, { id, token: playerToken, messages: [], lastPoll: now() });
    lobby.hostMessages.push(join);
    res.status(201).json({ peerId: id, token: playerToken });
  });

  app.get('/api/lobbies/:code/messages', getLobby, authenticate, (req, res) => {
    const lobby = req.lobby;
    if (req.peerId === 'host') {
      lobby.lastHostPoll = now();
      return res.json({ messages: lobby.hostMessages.splice(0) });
    }
    const player = lobby.players.get(req.peerId);
    player.lastPoll = now();
    res.json({ messages: player.messages.splice(0) });
  });

  app.post('/api/lobbies/:code/messages', getLobby, authenticate, (req, res) => {
    const { to, description, error, data } = req.body ?? {};
    if (Object.hasOwn(req.body ?? {}, 'data')) {
      if (typeof to !== 'string' || Object.keys(req.body).some((key) => key !== 'to' && key !== 'data')
        || Buffer.byteLength(JSON.stringify(data)) > 100000) {
        return res.status(400).json({ error: 'Invalid relay message.' });
      }
      const lobby = req.lobby;
      const validDirection = req.peerId === 'host' ? to !== 'host' : to === 'host';
      const mailbox = to === 'host' ? lobby.hostMessages : lobby.players.get(to)?.messages;
      const broadcast = req.peerId === 'host' && to === '*';
      if (!validDirection || (!mailbox && !broadcast)) return res.status(404).json({ error: 'Peer not found.' });
      const message = { type: 'data', from: req.peerId, data };
      const replaceable = req.peerId === 'host' ? data?.type === 'state' : data?.type === 'lobby-inputs';
      const targets = broadcast ? [...lobby.players.values()].map((player) => player.messages) : [mailbox];
      const deliveries = targets.map((messages) => {
        const previous = replaceable
          ? messages.findIndex((item) => item.type === 'data' && item.from === req.peerId && item.data?.type === data.type)
          : -1;
        const previousTime = messages[previous]?.data?.hostTime;
        const stale = req.peerId === 'host' && data?.type === 'state'
          && Number.isFinite(previousTime) && Number.isFinite(data.hostTime) && data.hostTime <= previousTime;
        const remaining = previous < 0 ? messages : messages.filter((_item, index) => index !== previous);
        return { messages, previous, stale, fits: stale || mailboxFits(remaining, message, to === 'host' ? lobby.players.size : 0) };
      });
      if (deliveries.some((delivery) => !delivery.fits)) {
        return res.status(429).json({ error: 'Peer mailbox is full.' });
      }
      for (const { messages, previous, stale } of deliveries) {
        if (stale) continue;
        if (previous >= 0) messages.splice(previous, 1);
        messages.push(message);
      }
      return res.sendStatus(204);
    }
    if (error !== undefined) {
      if (typeof to !== 'string' || typeof error !== 'string' || !error.trim()
        || error.length > MAX_ERROR_LENGTH || Object.keys(req.body).some((key) => key !== 'to' && key !== 'error')) {
        return res.status(400).json({ error: 'Invalid signaling message.' });
      }
      const mailbox = req.peerId === 'host' && to !== 'host' ? req.lobby.players.get(to)?.messages : undefined;
      if (!mailbox) return res.status(404).json({ error: 'Peer not found.' });
      const message = { type: 'error', from: 'host', error };
      if (!mailboxFits(mailbox, message)) return res.status(429).json({ error: 'Peer mailbox is full.' });
      mailbox.push(message);
      return res.sendStatus(204);
    }
    if (typeof to !== 'string' || !description || !['offer', 'answer'].includes(description.type)
      || typeof description.sdp !== 'string' || description.sdp.length > 100000) {
      return res.status(400).json({ error: 'Invalid signaling message.' });
    }
    const lobby = req.lobby;
    const validDirection = req.peerId === 'host' ? to !== 'host' && description.type === 'offer' : to === 'host' && description.type === 'answer';
    const mailbox = to === 'host' ? lobby.hostMessages : lobby.players.get(to)?.messages;
    if (!validDirection || !mailbox) return res.status(404).json({ error: 'Peer not found.' });
    const message = { from: req.peerId, type: 'signal', description };
    if (!mailboxFits(mailbox, message, to === 'host' ? lobby.players.size : 0)) {
      return res.status(429).json({ error: 'Peer mailbox is full.' });
    }
    mailbox.push(message);
    res.sendStatus(204);
  });

  app.delete('/api/lobbies/:code', getLobby, authenticate, (req, res) => {
    if (req.peerId !== 'host') return res.status(403).json({ error: 'Only the host can close the lobby.' });
    lobbies.delete(req.params.code.toUpperCase());
    res.sendStatus(204);
  });

  app.delete('/api/lobbies/:code/players/:peerId', getLobby, authenticate, (req, res) => {
    if (req.peerId !== 'host' && req.peerId !== req.params.peerId) return res.sendStatus(403);
    removePlayer(req.lobby, req.params.peerId);
    res.sendStatus(204);
  });

  app.use((error, _req, res, _next) => {
    if (error.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.' });
    if (error instanceof SyntaxError && 'body' in error) return res.status(400).json({ error: 'Invalid JSON.' });
    console.error('Lobby server error:', error);
    res.status(500).json({ error: 'Lobby server error.' });
  });
  return app;
}
