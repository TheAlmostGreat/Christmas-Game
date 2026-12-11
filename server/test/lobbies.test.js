import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/app.js';
import { readFileSync } from 'node:fs';

let server;
let base;
let clock = 1000000;

before(async () => {
  server = createApp({ allowedOrigins: ['https://party.example'], now: () => clock }).listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}/api`;
});
after(() => server.close());

async function call(path, { method = 'GET', token, body, origin } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';
  if (origin) headers.Origin = origin;
  return fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
}

test('health reports the packaged revision used to gate frontend publication', async () => {
  const { deploymentRevision } = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  const response = await call('/health');
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, revision: deploymentRevision });
});

test('host and players exchange signaling without sharing credentials', async () => {
  const created = await call('/lobbies', { method: 'POST' });
  assert.equal(created.status, 201);
  const host = await created.json();
  const joined = await call(`/lobbies/${host.code}/players`, {
    method: 'POST', body: { playerId: randomUUID(), displayName: '  Holly  ', avatarId: 'julia-2' }
  });
  const player = await joined.json();
  const join = await (await call(`/lobbies/${host.code}/messages`, { token: host.token })).json();
  assert.equal(join.messages[0].displayName, 'Holly');
  assert.equal(join.messages[0].avatarId, 'julia-2');
  assert.equal(join.messages[0].from, player.peerId);
  assert.equal(JSON.stringify(join).includes(player.token), false);

  assert.equal((await call(`/lobbies/${host.code}/messages`, {
    method: 'POST', token: host.token, body: { to: player.peerId, description: { type: 'offer', sdp: 'offer' } }
  })).status, 204);
  const offer = await (await call(`/lobbies/${host.code}/messages`, { token: player.token })).json();
  assert.equal(offer.messages[0].description.sdp, 'offer');
  assert.equal((await call(`/lobbies/${host.code}/messages`, {
    method: 'POST', token: player.token, body: { to: 'host', description: { type: 'answer', sdp: 'answer' } }
  })).status, 204);
  const answer = await (await call(`/lobbies/${host.code}/messages`, { token: host.token })).json();
  assert.equal(answer.messages[0].from, player.peerId);
  assert.equal(answer.messages[0].description.sdp, 'answer');
  assert.deepEqual((await (await call(`/lobbies/${host.code}/messages`, { token: host.token })).json()).messages, []);

  assert.equal((await call(`/lobbies/${host.code}`, { method: 'DELETE', token: player.token })).status, 403);
  assert.equal((await call(`/lobbies/${host.code}/messages`, { token: 'wrong' })).status, 401);
  assert.equal((await call(`/lobbies/${host.code}`, { method: 'DELETE', token: host.token })).status, 204);
  assert.equal((await call(`/lobbies/${host.code}/messages`, { token: host.token })).status, 404);
});

test('relays authenticated game data in both directions without cross-player access', async () => {
  const host = await createLobby();
  const player = await joinLobby(host);
  const other = await joinLobby(host);
  const path = `/lobbies/${host.code}/messages`;
  await call(path, { token: host.token });
  const post = (token, body) => call(path, { method: 'POST', token, body });
  assert.equal((await post(player.token, { to: 'host', data: { type: 'action', action: 1 } })).status, 204);
  assert.equal((await post(player.token, { to: other.peerId, data: 'spoof' })).status, 404);
  assert.equal((await post(player.token, { to: '*', data: 'spoof' })).status, 404);
  assert.equal((await post(host.token, { to: player.peerId, data: { type: 'state', round: 2 } })).status, 204);
  assert.equal((await post(host.token, { to: 'host', data: 'invalid' })).status, 404);
  assert.equal((await post(player.token, { to: 'host', data: 'x'.repeat(100001) })).status, 400);
  assert.equal((await post(player.token, { to: 'host', data: 1, from: 'host' })).status, 400);
  assert.deepEqual((await (await call(path, { token: host.token })).json()).messages,
    [{ type: 'data', from: player.peerId, data: { type: 'action', action: 1 } }]);
  assert.deepEqual((await (await call(path, { token: player.token })).json()).messages,
    [{ type: 'data', from: 'host', data: { type: 'state', round: 2 } }]);
  assert.deepEqual((await (await call(path, { token: other.token })).json()).messages, []);
  assert.equal((await post(host.token, { to: '*', data: { type: 'state', round: 3 } })).status, 204);
  for (const recipient of [player, other]) {
    assert.deepEqual((await (await call(path, { token: recipient.token })).json()).messages,
      [{ type: 'data', from: 'host', data: { type: 'state', round: 3 } }]);
  }
  await post(host.token, { to: player.peerId, data: { type: 'state', hostTime: 200, round: 'private' } });
  await post(host.token, { to: '*', data: { type: 'state', hostTime: 100, round: 'older shared state' } });
  assert.equal((await (await call(path, { token: player.token })).json()).messages[0].data.round, 'private');
  assert.equal((await (await call(path, { token: other.token })).json()).messages[0].data.round, 'older shared state');
  await call(`/lobbies/${host.code}`, { method: 'DELETE', token: host.token });
});

test('coalesces replaceable lobby inputs and state without losing ordered game actions', async () => {
  const host = await createLobby();
  const player = await joinLobby(host);
  const other = await joinLobby(host);
  const path = `/lobbies/${host.code}/messages`;
  await call(path, { token: host.token });
  const post = (token, to, data) => call(path, { method: 'POST', token, body: { to, data } });
  await post(player.token, 'host', { type: 'action', action: 1 });
  await post(player.token, 'host', { type: 'lobby-inputs', batch: { sequence: 1, buttons: [2] } });
  await post(other.token, 'host', { type: 'lobby-inputs', batch: { sequence: 1, buttons: [1] } });
  await post(player.token, 'host', { type: 'lobby-inputs', batch: { sequence: 1, buttons: [2, 0] } });
  await post(player.token, 'host', { type: 'action', action: 2 });
  const messages = (await (await call(path, { token: host.token })).json()).messages;
  assert.deepEqual(messages.filter((item) => item.data.type === 'action').map((item) => item.data.action), [1, 2]);
  assert.equal(messages.length, 4);
  assert.deepEqual(messages.find((item) => item.from === player.peerId && item.data.type === 'lobby-inputs').data.batch.buttons, [2, 0]);
  await post(host.token, player.peerId, { type: 'state', value: 1 });
  await post(host.token, player.peerId, { type: 'state', value: 2 });
  assert.deepEqual((await (await call(path, { token: player.token })).json()).messages,
    [{ type: 'data', from: 'host', data: { type: 'state', value: 2 } }]);
  await call(`/lobbies/${host.code}`, { method: 'DELETE', token: host.token });
});

test('mailbox byte accounting handles replacement, UTF-8, atomic broadcast and draining', async () => {
  const host = await createLobby();
  const player = await joinLobby(host);
  const other = await joinLobby(host);
  const path = `/lobbies/${host.code}/messages`;
  const post = (to, data) => call(path, { method: 'POST', token: host.token, body: { to, data } });
  await call(path, { token: host.token });
  assert.equal((await post(player.peerId, { type: 'event', text: 'é'.repeat(40000) })).status, 204);
  assert.equal((await post(player.peerId, { type: 'state', hostTime: 1, text: 'x'.repeat(40000) })).status, 204);
  assert.equal((await post(player.peerId, { type: 'state', hostTime: 2, text: 'x'.repeat(60000) })).status, 429);
  assert.equal((await post(player.peerId, { type: 'state', hostTime: 2, text: 'x'.repeat(10000) })).status, 204);
  assert.equal((await post(player.peerId, { type: 'event', text: 'x'.repeat(35000) })).status, 204);
  assert.equal((await post('*', { type: 'event', text: 'x'.repeat(10000) })).status, 429);
  assert.deepEqual((await (await call(path, { token: other.token })).json()).messages, []);
  const received = (await (await call(path, { token: player.token })).json()).messages;
  assert.deepEqual(received.map((message) => message.data.type), ['event', 'state', 'event']);
  assert.equal(received[1].data.hostTime, 2);
  assert.equal((await post('*', { type: 'event', text: 'x'.repeat(10000) })).status, 204);
  for (const recipient of [player, other]) {
    assert.equal((await (await call(path, { token: recipient.token })).json()).messages.length, 1);
  }
  await call(`/lobbies/${host.code}`, { method: 'DELETE', token: host.token });
});

test('a full 50-player room keeps only each player latest movement batch and reserves leave capacity', async () => {
  const host = await createLobby();
  const players = [];
  for (let index = 0; index < 50; index++) players.push(await joinLobby(host));
  const path = `/lobbies/${host.code}/messages`;
  await call(path, { token: host.token });
  assert.equal((await call(path, { method: 'POST', token: host.token, body: { to: '*', data: { type: 'state', players: 50 } } })).status, 204);
  for (const player of players) {
    assert.deepEqual((await (await call(path, { token: player.token })).json()).messages,
      [{ type: 'data', from: 'host', data: { type: 'state', players: 50 } }]);
  }
  for (let tick = 1; tick <= 3; tick++) {
    const responses = await Promise.all(players.map((player) => call(path, {
      method: 'POST', token: player.token, body: { to: 'host', data: {
        type: 'lobby-inputs', batch: { sequence: 1, buttons: Array(tick * 15).fill(2) }
      } }
    })));
    assert.ok(responses.every((response) => response.status === 204));
  }
  for (const player of players) await call(`/lobbies/${host.code}/players/${player.peerId}`, { method: 'DELETE', token: player.token });
  const messages = (await (await call(path, { token: host.token })).json()).messages;
  assert.equal(messages.filter((item) => item.type === 'data').length, 50);
  assert.equal(messages.filter((item) => item.type === 'leave').length, 50);
  assert.ok(messages.filter((item) => item.type === 'data').every((item) => item.data.batch.buttons.length === 45));
  await call(`/lobbies/${host.code}`, { method: 'DELETE', token: host.token });
});

test('validates input, CORS, and expires abandoned lobbies', async () => {
  const host = await (await call('/lobbies', { method: 'POST', origin: 'https://party.example' })).json();
  const invalid = await call(`/lobbies/${host.code}/players`, { method: 'POST', body: { playerId: 'bad', displayName: 'X' } });
  assert.equal(invalid.status, 400);
  const invalidAvatar = await call(`/lobbies/${host.code}/players`, { method: 'POST', body: { playerId: randomUUID(), displayName: 'X', avatarId: '../invalid' } });
  assert.equal(invalidAvatar.status, 400);
  const preflight = await call('/lobbies', { method: 'OPTIONS', origin: 'https://party.example' });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), 'https://party.example');
  assert.equal((await call('/lobbies', { method: 'OPTIONS', origin: 'https://untrusted.example' })).status, 403);
  clock += 120001;
  assert.equal((await call(`/lobbies/${host.code}/messages`, { token: host.token })).status, 404);
});

async function createLobby() {
  return (await call('/lobbies', { method: 'POST' })).json();
}

async function joinLobby(host) {
  const response = await call(`/lobbies/${host.code}/players`, {
    method: 'POST', body: { playerId: randomUUID(), displayName: 'Player' }
  });
  assert.equal(response.status, 201);
  return response.json();
}

test('only authenticated player polling renews presence; expiration and deletion notify once', async () => {
  const host = await createLobby();
  const idle = await joinLobby(host);
  const active = await joinLobby(host);
  const path = `/lobbies/${host.code}/messages`;
  await call(path, { token: host.token });
  clock += 119000;
  assert.equal((await call(path, { token: active.token })).status, 200);
  assert.equal((await call(path, { token: host.token })).status, 200);
  // Sending a message does not renew the idle player's polling lease.
  assert.equal((await call(path, { method: 'POST', token: idle.token, body: {
    to: 'host', description: { type: 'answer', sdp: 'answer' }
  } })).status, 204);
  clock += 1001;
  assert.equal((await call(path, { token: idle.token })).status, 401);
  const messages = (await (await call(path, { token: host.token })).json()).messages;
  assert.deepEqual(messages.filter((message) => message.type === 'leave'), [{ type: 'leave', from: idle.peerId }]);
  assert.equal((await call(path, { token: active.token })).status, 200);
  const replacement = await joinLobby(host);
  assert.equal((await call(`/lobbies/${host.code}/players/${active.peerId}`, { method: 'DELETE', token: replacement.token })).status, 403);
  assert.equal((await call(`/lobbies/${host.code}/players/${active.peerId}`, { method: 'DELETE', token: active.token })).status, 204);
  assert.equal((await call(`/lobbies/${host.code}/players/${active.peerId}`, { method: 'DELETE', token: host.token })).status, 204);
  assert.equal((await call(path, { token: active.token })).status, 401);
  const remaining = (await (await call(path, { token: host.token })).json()).messages;
  assert.equal(remaining.filter((message) => message.type === 'leave' && message.from === active.peerId).length, 1);
  await call(`/lobbies/${host.code}`, { method: 'DELETE', token: host.token });
});

test('reserved mailbox capacity delivers every leave even when the host is busy', async () => {
  const host = await createLobby();
  const players = [];
  for (let i = 0; i < 50; i++) players.push(await joinLobby(host));
  const path = `/lobbies/${host.code}/messages`;
  assert.equal((await call(path, { method: 'POST', token: players[0].token, body: {
    to: 'host', description: { type: 'answer', sdp: 'answer' }
  } })).status, 429);
  clock += 119000;
  // The host drains its first messages and continues polling while players go idle.
  assert.equal((await (await call(path, { token: host.token })).json()).messages.length, 50);
  for (const player of players) {
    assert.equal((await call(path, { method: 'POST', token: player.token, body: {
      to: 'host', description: { type: 'answer', sdp: 'answer' }
    } })).status, 204);
  }
  assert.equal((await call(path, { method: 'POST', token: players[0].token, body: {
    to: 'host', description: { type: 'answer', sdp: 'answer' }
  } })).status, 429);
  clock += 1001;
  assert.equal((await call(`/lobbies/${host.code}/players`, {
    method: 'POST', body: { playerId: randomUUID(), displayName: 'Waiting' }
  })).status, 429);
  const messages = (await (await call(path, { token: host.token })).json()).messages;
  const leaves = messages.filter((message) => message.type === 'leave');
  assert.equal(messages.length, 100);
  assert.equal(leaves.length, 50);
  assert.deepEqual(new Set(leaves.map((message) => message.from)), new Set(players.map((player) => player.peerId)));
  await joinLobby(host);
  await call(`/lobbies/${host.code}`, { method: 'DELETE', token: host.token });
});

test('host errors are validated, isolated and bounded', async () => {
  const host = await createLobby();
  const player = await joinLobby(host);
  const other = await joinLobby(host);
  const path = `/lobbies/${host.code}/messages`;
  const post = (token, body) => call(path, { method: 'POST', token, body });
  for (const body of [
    { to: player.peerId, error: '' }, { to: player.peerId, error: '  ' },
    { to: player.peerId, error: 1 }, { to: player.peerId, error: 'x'.repeat(1001) },
    { to: player.peerId, error: 'failure', description: { type: 'offer', sdp: 'x' } },
    { to: player.peerId, error: 'failure', from: 'host' }
  ]) assert.equal((await post(host.token, body)).status, 400);
  assert.equal((await post(player.token, { to: other.peerId, error: 'spoof' })).status, 404);
  assert.equal((await post(player.token, { to: other.peerId, description: { type: 'offer', sdp: 'spoof' } })).status, 404);
  assert.equal((await post(host.token, { to: 'host', error: 'failure' })).status, 404);
  assert.equal((await post(host.token, { to: 'missing', error: 'failure' })).status, 404);
  assert.equal((await post(host.token, { to: player.peerId, error: 'connection failed' })).status, 204);
  assert.deepEqual((await (await call(path, { token: player.token })).json()).messages,
    [{ type: 'error', from: 'host', error: 'connection failed' }]);
  assert.deepEqual((await (await call(path, { token: other.token })).json()).messages, []);
  for (let i = 0; i < 100; i++) assert.equal((await post(host.token, { to: player.peerId, error: 'x' })).status, 204);
  assert.equal((await post(host.token, { to: player.peerId, error: 'x' })).status, 429);
  assert.equal((await (await call(path, { token: player.token })).json()).messages.length, 100);
  assert.equal((await post(host.token, { to: player.peerId, description: { type: 'offer', sdp: 'x'.repeat(100000) } })).status, 204);
  assert.equal((await post(host.token, { to: player.peerId, description: { type: 'offer', sdp: 'x'.repeat(100000) } })).status, 429);
  await call(`/lobbies/${host.code}`, { method: 'DELETE', token: host.token });
});

test('lobby creation is capped and expired lobbies are reclaimed', async () => {
  const hosts = [];
  for (let i = 0; i < 100; i++) {
    const response = await call('/lobbies', { method: 'POST' });
    assert.equal(response.status, 201);
    hosts.push(await response.json());
  }
  assert.equal((await call('/lobbies', { method: 'POST' })).status, 429);
  clock += 120001;
  assert.equal((await call('/lobbies', { method: 'POST' })).status, 201);
});

test('authenticated event streams deliver joins and data immediately and close with the lobby', async () => {
  const host = await createLobby();
  const events = `/lobbies/${host.code}/events`;
  assert.equal((await call(events, { token: 'wrong' })).status, 401);
  const response = await call(events, { token: host.token, origin: 'https://party.example' });
  assert.match(response.headers.get('content-type'), /text\/event-stream/);
  assert.equal(response.headers.get('access-control-allow-origin'), 'https://party.example');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  await reader.read();
  const player = await joinLobby(host);
  const join = decoder.decode((await reader.read()).value);
  assert.equal(JSON.parse(join.slice(6)).messages[0].from, player.peerId);
  await call(`/lobbies/${host.code}/messages`, { method: 'POST', token: player.token, body: { to: 'host', data: { type: 'action', value: 1 } } });
  const action = decoder.decode((await reader.read()).value);
  assert.equal(JSON.parse(action.slice(6)).messages[0].data.value, 1);
  await call(`/lobbies/${host.code}`, { method: 'DELETE', token: host.token });
  assert.equal((await reader.read()).done, true);
});

test('long polls wait for and immediately deliver messages and clean up on abort', async () => {
  const host = await createLobby();
  const path = `/lobbies/${host.code}/messages`;
  const controller = new AbortController();
  let settled = false;
  const pending = fetch(base + path + '?wait=1', { headers: { Authorization: `Bearer ${host.token}` }, signal: controller.signal }).then((response) => { settled = true; return response; });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.equal(settled, false);
  const player = await joinLobby(host);
  const result = await pending;
  assert.equal((await result.json()).messages[0].from, player.peerId);
  const abandoned = fetch(base + path + '?wait=1', { headers: { Authorization: `Bearer ${host.token}` }, signal: controller.signal });
  controller.abort();
  await assert.rejects(abandoned);
  await call(`/lobbies/${host.code}`, { method: 'DELETE', token: host.token });
});
