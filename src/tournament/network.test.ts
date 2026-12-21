import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { LobbyConnection } from './network';

describe('HTTPS lobby connection', () => {
    let server: Server;
    const nativeFetch = globalThis.fetch;
    beforeAll(async () => {
        // The JavaScript server has no TypeScript declaration.
        // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
        const { createApp } = await import('../../server/src/app.js') as { createApp: () => { listen: (port: number) => Server } };
        server = createApp().listen(0);
        await new Promise<void>((resolve) => { server.once('listening', resolve); });
        const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
        vi.stubGlobal('window', globalThis);
        vi.stubGlobal('fetch', (input: string, init?: RequestInit) =>
            nativeFetch(input.replace('http://localhost:3001', base), init));
    });
    afterAll(async () => {
        vi.unstubAllGlobals();
        await new Promise<void>((resolve, reject) => {
            server.close((error) => { if (error) reject(error); else resolve(); });
        });
    });

    it('connects a host and player and exchanges ordered actions and state', async () => {
        const errors: string[] = [];
        let resolvePlayer!: () => void;
        let resolveActions!: () => void;
        const connected = new Promise<void>((resolve) => { resolvePlayer = resolve; });
        const received = new Promise<void>((resolve) => { resolveActions = resolve; });
        const actions: unknown[] = [];
        const states: unknown[] = [];
        const closed: string[] = [];
        const host = await LobbyConnection.host({
            onOpen: () => { host.broadcast({ type: 'state', value: 1 }); },
            onClose: (peerId) => { closed.push(peerId); },
            onData: (_peer, data) => {
                actions.push(data);
                if (actions.length === 2) resolveActions();
            },
            onError: (message) => { errors.push(message); }
        });
        const player = await LobbyConnection.join(host.code, crypto.randomUUID(), 'Player', 'julia-2', {
            onOpen: () => { resolvePlayer(); },
            onClose: (peerId) => { closed.push(peerId); },
            onData: (_peer, data) => { states.push(data); },
            onError: (message) => { errors.push(message); }
        });
        try {
            await connected;
            player.send('host', { action: 1 });
            player.send('host', { action: 2 });
            await received;
            expect(states).toEqual([{ type: 'state', value: 1 }]);
            expect(actions).toEqual([{ action: 1 }, { action: 2 }]);
            expect(errors).toEqual([]);
            expect(closed).toEqual([]);
        } finally {
            await player.close();
            await host.close();
        }
    }, 10000);

    it('joins without sending an avatar for name-only entry', async () => {
        const realFetch = globalThis.fetch;
        let body: Record<string, unknown> | undefined;
        vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
            if (init?.method === 'POST' && input.endsWith('/players') && typeof init.body === 'string') {
                body = JSON.parse(init.body) as Record<string, unknown>;
            }
            return realFetch(input, init);
        });
        let opened!: () => void;
        const connected = new Promise<void>((resolve) => { opened = resolve; });
        const host = await LobbyConnection.host({
            onOpen: (peerId) => { host.send(peerId, { type: 'state' }); },
            onClose: () => undefined, onData: () => undefined, onError: (message) => { throw new Error(message); }
        });
        const player = await LobbyConnection.join(host.code, crypto.randomUUID(), 'Player', null, {
            onOpen: () => { opened(); }, onClose: () => undefined, onData: () => undefined,
            onError: (message) => { throw new Error(message); }
        });
        try {
            await connected;
            expect(body).toMatchObject({ displayName: 'Player' });
            expect(body).not.toHaveProperty('avatarId');
        } finally {
            await player.close(); await host.close();
            vi.stubGlobal('fetch', realFetch);
        }
    }, 10000);

    it('falls back to long polling when the event stream is unavailable', async () => {
        const realFetch = globalThis.fetch;
        let polls = 0;
        vi.stubGlobal('fetch', (input: string, init?: RequestInit) => {
            if (input.endsWith('/events')) return Promise.resolve(new Response(null, { status: 404 }));
            if (input.includes('/messages?wait=1')) polls++;
            return realFetch(input, init);
        });
        let opened!: () => void;
        const connected = new Promise<void>((resolve) => { opened = resolve; });
        const errors: string[] = [];
        const host = await LobbyConnection.host({
            onOpen: (peerId) => { host.send(peerId, { type: 'state' }); },
            onClose: () => undefined, onData: () => undefined, onError: (message) => { errors.push(message); }
        });
        const player = await LobbyConnection.join(host.code, crypto.randomUUID(), 'Player', 'harry', {
            onOpen: () => { opened(); }, onClose: () => undefined, onData: () => undefined,
            onError: (message) => { errors.push(message); }
        });
        try {
            await connected;
            expect(polls).toBeGreaterThanOrEqual(2);
            expect(errors).toEqual([]);
        } finally {
            await player.close(); await host.close();
            vi.stubGlobal('fetch', realFetch);
        }
    }, 10000);

    it('replaces queued movement batches on a slow connection without dropping game actions', async () => {
        let opened!: () => void;
        const connected = new Promise<void>((resolve) => { opened = resolve; });
        const errors: string[] = [];
        const host = await LobbyConnection.host({
            onOpen: (peerId) => { host.send(peerId, { type: 'state' }); },
            onClose: () => undefined, onData: () => undefined, onError: (message) => { errors.push(message); }
        });
        const player = await LobbyConnection.join(host.code, crypto.randomUUID(), 'Player', 'harry', {
            onOpen: () => { opened(); }, onClose: () => undefined, onData: () => undefined,
            onError: (message) => { errors.push(message); }
        });
        const realFetch = globalThis.fetch;
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const sent: { type: string; value: number }[] = [];
        try {
            await connected;
            vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
                if (init?.method === 'POST' && input.endsWith('/messages')) {
                    if (typeof init.body !== 'string') throw new Error('Expected a JSON message body.');
                    const { data } = JSON.parse(init.body) as { data: { type: string; value: number } };
                    sent.push(data);
                    if (data.type === 'lobby-inputs' && data.value === 1) await gate;
                }
                return realFetch(input, init);
            });
            player.send('host', { type: 'lobby-inputs', value: 1 });
            player.send('host', { type: 'lobby-inputs', value: 2 });
            player.send('host', { type: 'action', value: 3 });
            player.send('host', { type: 'lobby-inputs', value: 4 });
            await vi.waitFor(() => { expect(sent).toEqual([
                { type: 'lobby-inputs', value: 1 }, { type: 'action', value: 3 }
            ]); });
            release();
            await vi.waitFor(() => { expect(sent).toEqual([
                { type: 'lobby-inputs', value: 1 }, { type: 'action', value: 3 }, { type: 'lobby-inputs', value: 4 }
            ]); });
            expect(errors).toEqual([]);
        } finally {
            release(); vi.stubGlobal('fetch', realFetch);
            await player.close(); await host.close();
        }
    }, 10000);

    it('coalesces only adjacent pending game inputs without crossing a discrete action', async () => {
        let opened!: () => void;
        const connected = new Promise<void>((resolve) => { opened = resolve; });
        const host = await LobbyConnection.host({
            onOpen: (peerId) => { host.send(peerId, { type: 'state' }); },
            onClose: () => undefined, onData: () => undefined, onError: (message) => { throw new Error(message); }
        });
        const player = await LobbyConnection.join(host.code, crypto.randomUUID(), 'Player', 'harry', {
            onOpen: () => { opened(); }, onClose: () => undefined, onData: () => undefined,
            onError: (message) => { throw new Error(message); }
        });
        const realFetch = globalThis.fetch;
        let release!: () => void;
        const gate = new Promise<void>((resolve) => { release = resolve; });
        const sent: number[] = [];
        try {
            await connected;
            vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
                if (init?.method === 'POST' && input.endsWith('/messages')) {
                    if (typeof init.body !== 'string') throw new Error('Expected a JSON message body.');
                    const { data } = JSON.parse(init.body) as { data: { value: number } };
                    sent.push(data.value);
                    if (data.value === 1) await gate;
                }
                return realFetch(input, init);
            });
            player.send('host', { value: 1 }, 'movement');
            player.send('host', { value: 2 }, 'movement');
            player.send('host', { value: 3 }, 'movement');
            player.send('host', { value: 4 });
            player.send('host', { value: 5 }, 'movement');
            player.send('host', { value: 6 }, 'movement');
            player.send('host', { value: 7 }, 'other-round');
            release();
            await vi.waitFor(() => { expect(sent).toEqual([1, 3, 4, 6, 7]); });
        } finally {
            release(); vi.stubGlobal('fetch', realFetch);
            await player.close(); await host.close();
        }
    }, 10000);
});
