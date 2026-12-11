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

  const messageSizes = new WeakMap();
  function messageSize(message) {
    let size = messageSizes.get(message);
    if (size === undefined) {
      size = Buffer.byteLength(JSON.stringify(message));
      messageSizes.set(message, size);
    }
    return size;
  }

  function mailboxFits(mailbox, message, reservedLeaves = 0, previous = -1) {
    // Reserve both a message slot and bytes for every player who may still leave.
    const removedBytes = previous < 0 ? 0 : messageSize(mailbox.messages[previous]);
    return mailbox.messages.length + 1 - (previous < 0 ? 0 : 1) + reservedLeaves <= MAX_MESSAGES
      && mailbox.bytes - removedBytes + messageSize(message) + reservedLeaves * LEAVE_RESERVATION_BYTES <= MAX_MAILBOX_BYTES;
  }

  function pushMessage(mailbox, message) {
    mailbox.messages.push(message);
    mailbox.bytes += messageSize(message);
    mailbox.notify?.();
  }

  function drainMailbox(mailbox) {
    mailbox.bytes = 0;
    return mailbox.messages.splice(0);
  }

  function removePlayer(lobby, id) {
    const player = lobby.players.get(id);
    if (!player || !lobby.players.delete(id)) return;
    player.mailbox.close?.();
    pushMessage(lobby.hostMessages, { type: 'leave', from: id });
  }

  function dropLobby(key, lobby) {
    lobbies.delete(key);
    lobby.hostMessages.close?.();
    for (const player of lobby.players.values()) player.mailbox.close?.();
  }

  function getLobby(req, res, next) {
    const lobby = lobbies.get(req.params.code.toUpperCase());
    if (!lobby || now() - lobby.lastHostPoll > LOBBY_TTL) {
      if (lobby) dropLobby(req.params.code.toUpperCase(), lobby);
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
      if (now() - lobby.lastHostPoll > LOBBY_TTL) dropLobby(key, lobby);
    }
    if (lobbies.size >= MAX_LOBBIES) return res.status(429).json({ error: 'Too many lobbies. Try again.' });
    let lobbyCode;
    do { lobbyCode = code(); } while (lobbies.has(lobbyCode));
    const hostToken = token();
    lobbies.set(lobbyCode, { hostToken, players: new Map(), hostMessages: { messages: [], bytes: 0 }, lastHostPoll: now() });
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
    lobby.players.set(id, { id, token: playerToken, mailbox: { messages: [], bytes: 0 }, lastPoll: now() });
    pushMessage(lobby.hostMessages, join);
    res.status(201).json({ peerId: id, token: playerToken });
  });

  function receive(req, res, streaming) {
    const lobby = req.lobby;
    const player = req.peerId === 'host' ? undefined : lobby.players.get(req.peerId);
    const mailbox = player?.mailbox ?? lobby.hostMessages;
    const renew = () => { if (player) player.lastPoll = now(); else lobby.lastHostPoll = now(); };
    renew();
    const waiting = streaming || req.query.wait === '1';
    if (!waiting) return res.json({ messages: drainMailbox(mailbox) });

    // Only one receiver owns a mailbox, including during reconnects.
    mailbox.close?.();
    let blocked = false;
    let closed = false;
    let timeout;
    const cleanup = () => {
      if (closed) return;
      closed = true;
      clearTimeout(timeout);
      clearInterval(heartbeat);
      if (mailbox.notify === deliver) { delete mailbox.notify; delete mailbox.close; }
    };
    const close = () => { cleanup(); if (!res.writableEnded) res.end(); };
    const deliver = () => {
      if (closed || blocked || !mailbox.messages.length) return;
      const messages = drainMailbox(mailbox);
      if (streaming) blocked = !res.write(`data: ${JSON.stringify({ messages })}\n\n`);
      else { cleanup(); res.json({ messages }); }
    };
    const heartbeat = streaming ? setInterval(() => {
      if (!blocked) { renew(); blocked = !res.write(': keepalive\n\n'); }
    }, 15000) : undefined;
    mailbox.notify = deliver;
    mailbox.close = close;
    res.on('close', cleanup);
    res.on('drain', () => { blocked = false; deliver(); });
    if (streaming) {
      res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
      res.flushHeaders();
      res.write(': connected\n\n');
    } else timeout = setTimeout(() => { cleanup(); res.json({ messages: [] }); }, 25000);
    deliver();
  }

  app.get('/api/lobbies/:code/messages', getLobby, authenticate, (req, res) => receive(req, res, false));
  app.get('/api/lobbies/:code/events', getLobby, authenticate, (req, res) => receive(req, res, true));

  app.post('/api/lobbies/:code/messages', getLobby, authenticate, (req, res) => {
    const { to, description, error, data } = req.body ?? {};
    if (Object.hasOwn(req.body ?? {}, 'data')) {
      if (typeof to !== 'string' || Object.keys(req.body).some((key) => key !== 'to' && key !== 'data')
        || Buffer.byteLength(JSON.stringify(data)) > 100000) {
        return res.status(400).json({ error: 'Invalid relay message.' });
      }
      const lobby = req.lobby;
      const validDirection = req.peerId === 'host' ? to !== 'host' : to === 'host';
      const mailbox = to === 'host' ? lobby.hostMessages : lobby.players.get(to)?.mailbox;
      const broadcast = req.peerId === 'host' && to === '*';
      if (!validDirection || (!mailbox && !broadcast)) return res.status(404).json({ error: 'Peer not found.' });
      const message = { type: 'data', from: req.peerId, data };
      const replaceable = req.peerId === 'host' ? data?.type === 'state' : data?.type === 'lobby-inputs';
      const targets = broadcast ? [...lobby.players.values()].map((player) => player.mailbox) : [mailbox];
      const deliveries = targets.map((target) => {
        const messages = target.messages;
        const previous = replaceable
          ? messages.findIndex((item) => item.type === 'data' && item.from === req.peerId && item.data?.type === data.type)
          : -1;
        const previousTime = messages[previous]?.data?.hostTime;
        const stale = req.peerId === 'host' && data?.type === 'state'
          && Number.isFinite(previousTime) && Number.isFinite(data.hostTime) && data.hostTime <= previousTime;
        return { target, previous, stale, fits: stale || mailboxFits(target, message, to === 'host' ? lobby.players.size : 0, previous) };
      });
      if (deliveries.some((delivery) => !delivery.fits)) {
        return res.status(429).json({ error: 'Peer mailbox is full.' });
      }
      for (const { target, previous, stale } of deliveries) {
        if (stale) continue;
        if (previous >= 0) {
          target.bytes -= messageSize(target.messages[previous]);
          target.messages.splice(previous, 1);
        }
        pushMessage(target, message);
      }
      return res.sendStatus(204);
    }
    if (error !== undefined) {
      if (typeof to !== 'string' || typeof error !== 'string' || !error.trim()
        || error.length > MAX_ERROR_LENGTH || Object.keys(req.body).some((key) => key !== 'to' && key !== 'error')) {
        return res.status(400).json({ error: 'Invalid signaling message.' });
      }
      const mailbox = req.peerId === 'host' && to !== 'host' ? req.lobby.players.get(to)?.mailbox : undefined;
      if (!mailbox) return res.status(404).json({ error: 'Peer not found.' });
      const message = { type: 'error', from: 'host', error };
      if (!mailboxFits(mailbox, message)) return res.status(429).json({ error: 'Peer mailbox is full.' });
      pushMessage(mailbox, message);
      return res.sendStatus(204);
    }
    if (typeof to !== 'string' || !description || !['offer', 'answer'].includes(description.type)
      || typeof description.sdp !== 'string' || description.sdp.length > 100000) {
      return res.status(400).json({ error: 'Invalid signaling message.' });
    }
    const lobby = req.lobby;
    const validDirection = req.peerId === 'host' ? to !== 'host' && description.type === 'offer' : to === 'host' && description.type === 'answer';
    const mailbox = to === 'host' ? lobby.hostMessages : lobby.players.get(to)?.mailbox;
    if (!validDirection || !mailbox) return res.status(404).json({ error: 'Peer not found.' });
    const message = { from: req.peerId, type: 'signal', description };
    if (!mailboxFits(mailbox, message, to === 'host' ? lobby.players.size : 0)) {
      return res.status(429).json({ error: 'Peer mailbox is full.' });
    }
    pushMessage(mailbox, message);
    res.sendStatus(204);
  });

  app.delete('/api/lobbies/:code', getLobby, authenticate, (req, res) => {
    if (req.peerId !== 'host') return res.status(403).json({ error: 'Only the host can close the lobby.' });
    dropLobby(req.params.code.toUpperCase(), req.lobby);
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
