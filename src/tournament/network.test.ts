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
            onOpen: (peerId) => { host.send(peerId, { type: 'state', value: 1 }); },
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
});
