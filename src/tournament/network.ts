import type { AvatarId } from './avatars';

type RelayMessage =
    | { type: 'join'; from: string; playerId: string; displayName: string; avatarId?: string }
    | { type: 'leave'; from: string }
    | { type: 'data'; from: string; data: unknown };

interface Callbacks {
    onOpen: (peerId: string, playerId?: string, displayName?: string, avatarId?: string) => void;
    onClose: (peerId: string) => void;
    onData: (peerId: string, data: unknown) => void;
    onError: (message: string) => void;
}

function apiUrl(): string {
    const url = import.meta.env.VITE_LOBBY_API_URL;
    return (url ?? (import.meta.env.DEV
        ? 'http://localhost:3001'
        : 'https://alex-christmas-game-fbbvfeevhzcngeg2.westcentralus-01.azurewebsites.net')).replace(/\/$/, '');
}

async function request<T>(path: string, options: RequestInit = {}, token?: string): Promise<T> {
    const headers = new Headers(options.headers);
    if (options.body) headers.set('Content-Type', 'application/json');
    if (token) headers.set('Authorization', `Bearer ${token}`);
    const response = await fetch(`${apiUrl()}${path}`, { ...options, headers });
    if (!response.ok) {
        const body = await response.json().catch(() => null) as { error?: string } | null;
        throw new Error(body?.error ?? `Lobby server error (${response.status}).`);
    }
    return response.status === 204 ? undefined as T : await response.json() as T;
}

export class LobbyConnection {
    private peers = new Set<string>();
    private pending = new Map<string, { body: string; replaceable: boolean; coalesceKey?: string }[]>();
    private sending = new Set<string>();
    private stopped = false;
    private timer: number | undefined;
    private receiveController: AbortController | undefined;
    private joinTimeout: number | undefined;

    private constructor(
        readonly code: string,
        private readonly token: string,
        private readonly role: 'host' | 'player',
        private readonly peerId: string,
        private readonly callbacks: Callbacks
    ) {}

    static async host(callbacks: Callbacks): Promise<LobbyConnection> {
        const result = await request<{ code: string; token: string }>('/api/lobbies', { method: 'POST' });
        const lobby = new LobbyConnection(result.code, result.token, 'host', 'host', callbacks);
        lobby.connect();
        return lobby;
    }

    static async join(code: string, playerId: string, displayName: string, avatarId: AvatarId | null, callbacks: Callbacks): Promise<LobbyConnection> {
        const result = await request<{ peerId: string; token: string }>(`/api/lobbies/${encodeURIComponent(code)}/players`, {
            method: 'POST', body: JSON.stringify({ playerId, displayName, ...(avatarId ? { avatarId } : {}) })
        });
        const lobby = new LobbyConnection(code, result.token, 'player', result.peerId, callbacks);
        lobby.joinTimeout = window.setTimeout(() => {
            lobby.fail(new Error('Connecting to the host timed out. Leave and try again.'));
            callbacks.onClose('host');
        }, 60000);
        lobby.connect();
        return lobby;
    }

    private get messagesPath(): string {
        return `/api/lobbies/${encodeURIComponent(this.code)}/messages`;
    }

    private fail(error: unknown): void {
        if (!this.stopped) this.callbacks.onError(error instanceof Error ? error.message : 'The lobby connection failed.');
    }

    private deliver(messages: RelayMessage[]): void {
        if (this.stopped) return;
        for (const message of messages) {
            if (message.type === 'join' && this.role === 'host') {
                this.peers.add(message.from);
                this.callbacks.onOpen(message.from, message.playerId, message.displayName, message.avatarId);
            } else if (message.type === 'leave' && this.role === 'host') {
                this.removePeer(message.from, false);
            } else if (message.type === 'data') {
                if (this.role === 'player' && message.from === 'host' && !this.peers.has('host')) {
                    this.peers.add('host');
                    if (this.joinTimeout !== undefined) clearTimeout(this.joinTimeout);
                    this.callbacks.onOpen('host');
                }
                if (this.peers.has(message.from)) this.callbacks.onData(message.from, message.data);
            }
        }
    }

    private connect(): void {
        const controller = new AbortController();
        this.receiveController = controller;
        // Proxies can accept a stream but buffer it indefinitely.
        let timeout = window.setTimeout(() => { controller.abort(); }, 5000);
        void (async () => {
            try {
                const response = await fetch(`${apiUrl()}/api/lobbies/${encodeURIComponent(this.code)}/events`, {
                    headers: { Authorization: `Bearer ${this.token}` }, signal: controller.signal
                });
                if (!response.ok || !response.body || !response.headers.get('content-type')?.includes('text/event-stream')) throw new Error('Streaming unavailable.');
                const reader = response.body.getReader();
                const decoder = new TextDecoder();
                let buffer = '';
                while (!this.stopped) {
                    const { value, done } = await reader.read();
                    if (done) throw new Error('Stream closed.');
                    clearTimeout(timeout);
                    timeout = window.setTimeout(() => { controller.abort(); }, 35000);
                    buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
                    let end: number;
                    while ((end = buffer.indexOf('\n\n')) >= 0) {
                        const event = buffer.slice(0, end);
                        buffer = buffer.slice(end + 2);
                        const data = event.split('\n').filter((line) => line.startsWith('data:')).map((line) => line.slice(5).trimStart()).join('\n');
                        if (data) this.deliver((JSON.parse(data) as { messages: RelayMessage[] }).messages);
                    }
                }
            } catch {
                controller.abort();
                if (!this.stopped) this.poll();
            } finally {
                clearTimeout(timeout);
            }
        })();
    }

    private poll(): void {
        if (this.stopped) return;
        const controller = new AbortController();
        this.receiveController = controller;
        const started = Date.now();
        void request<{ messages: RelayMessage[] }>(`${this.messagesPath}?wait=1`, { signal: controller.signal }, this.token)
            .then(({ messages }) => {
                if (this.stopped) return;
                this.deliver(messages);
                // Older servers ignore wait; avoid a tight loop during a rolling deployment.
                const delay = messages.length ? 0 : Math.max(0, 200 - (Date.now() - started));
                this.timer = window.setTimeout(() => { this.poll(); }, delay);
            })
            .catch((error: unknown) => {
                this.fail(error);
                if (this.role === 'player' && !this.stopped) {
                    if (this.joinTimeout !== undefined) clearTimeout(this.joinTimeout);
                    this.peers.delete('host');
                    this.callbacks.onClose('host');
                }
            });
    }

    private removePeer(id: string, notifyServer = true): void {
        if (!this.peers.delete(id)) return;
        this.pending.delete(id);
        this.pending.delete(`${id}:state`);
        if (!this.stopped) this.callbacks.onClose(id);
        if (this.role === 'host' && !this.stopped && notifyServer) {
            void request(`/api/lobbies/${encodeURIComponent(this.code)}/players/${encodeURIComponent(id)}`, { method: 'DELETE' }, this.token)
                .catch((error: unknown) => { this.fail(error); });
        }
    }

    private flush(id: string): void {
        if (this.stopped || this.sending.has(id)) return;
        const queue = this.pending.get(id);
        const message = queue?.shift();
        if (!message) return;
        this.sending.add(id);
        void request(this.messagesPath, { method: 'POST', body: message.body }, this.token)
            .then(() => {
                this.sending.delete(id);
                this.flush(id);
            })
            .catch((error: unknown) => {
                this.sending.delete(id);
                this.pending.delete(id);
                this.fail(error);
            });
    }

    send(peerId: string, data: unknown, coalesceKey?: string): void {
        if (!this.peers.has(peerId)) throw new Error('The player is not connected.');
        this.enqueue(peerId, data, coalesceKey);
    }

    private enqueue(peerId: string, data: unknown, coalesceKey?: string): void {
        const body = JSON.stringify({ to: peerId, data });
        if (!body || body.length > 100000) throw new Error('Invalid peer message.');
        const replaceable = typeof data === 'object' && data !== null && 'type' in data
            && (this.role === 'host' ? data.type === 'state' : data.type === 'lobby-inputs');
        const lane = replaceable ? `${peerId}:state` : peerId;
        const queue = this.pending.get(lane) ?? [];
        if (replaceable) {
            for (let index = queue.length - 1; index >= 0; index--) if (queue[index]!.replaceable) queue.splice(index, 1);
        }
        if (coalesceKey && queue.at(-1)?.coalesceKey === coalesceKey) queue.pop();
        if (queue.length >= 100) throw new Error('The connection is busy. Try again.');
        queue.push({ body, replaceable, ...(coalesceKey ? { coalesceKey } : {}) });
        this.pending.set(lane, queue);
        this.flush(lane);
    }

    broadcast(data: unknown): void {
        if (this.role === 'host') {
            if (this.peers.size) this.enqueue('*', data);
        } else for (const id of this.peers) this.send(id, data);
    }

    broadcastToPeers(dataForPeer: (peerId: string) => unknown): void {
        for (const id of this.peers) {
            const data = dataForPeer(id);
            if (data !== undefined) this.send(id, data);
        }
    }

    disconnect(peerId: string): void {
        this.removePeer(peerId);
    }

    async close(): Promise<void> {
        this.stopped = true;
        this.receiveController?.abort();
        if (this.timer !== undefined) clearTimeout(this.timer);
        if (this.joinTimeout !== undefined) clearTimeout(this.joinTimeout);
        this.peers.clear();
        this.pending.clear();
        const path = this.role === 'host' ? '' : `/players/${encodeURIComponent(this.peerId)}`;
        await request(`/api/lobbies/${encodeURIComponent(this.code)}${path}`, { method: 'DELETE' }, this.token);
    }
}
