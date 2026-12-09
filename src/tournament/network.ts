import type { AvatarId } from './avatars';

interface Description { type: 'offer' | 'answer'; sdp: string }
type SignalMessage =
    | { type: 'join'; from: string; playerId: string; displayName: string; avatarId?: string }
    | { type: 'signal'; from: string; description: Description }
    | { type: 'leave'; from: string }
    | { type: 'error'; from: string; error: string };

interface Callbacks {
    onOpen: (peerId: string, playerId?: string, displayName?: string, avatarId?: string) => void;
    onClose: (peerId: string) => void;
    onData: (peerId: string, data: unknown) => void;
    onError: (message: string) => void;
}

interface Peer {
    connection: RTCPeerConnection;
    channel?: RTCDataChannel;
    timeout?: number;
}

function apiUrl(): string {
    const url = import.meta.env.VITE_LOBBY_API_URL;
    return (url ?? (import.meta.env.DEV
        ? 'http://localhost:3001'
        : 'https://alex-christmas-game-fbbvfeevhzcngeg2.westcentralus-01.azurewebsites.net')).replace(/\/$/, '');
}

function iceServers(): RTCIceServer[] {
    const configured = import.meta.env.VITE_ICE_SERVERS;
    if (!configured) return [{ urls: 'stun:stun.l.google.com:19302' }];
    const value: unknown = JSON.parse(configured);
    if (!Array.isArray(value) || !value.every((item: unknown) =>
        typeof item === 'object' && item !== null && 'urls' in item &&
        (typeof item.urls === 'string' || (Array.isArray(item.urls) && item.urls.every((url: unknown) => typeof url === 'string'))))) {
        throw new Error('VITE_ICE_SERVERS must be a JSON array of ICE server configurations.');
    }
    return value as RTCIceServer[];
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

async function localDescription(connection: RTCPeerConnection): Promise<Description> {
    if (connection.iceGatheringState !== 'complete') {
        await new Promise<void>((resolve, reject) => {
            const timeout = window.setTimeout(() => {
                connection.removeEventListener('icegatheringstatechange', change);
                reject(new Error('Connection setup timed out while gathering network addresses.'));
            }, 15000);
            function change(): void {
                if (connection.iceGatheringState === 'complete') {
                    clearTimeout(timeout);
                    connection.removeEventListener('icegatheringstatechange', change);
                    resolve();
                }
            }
            connection.addEventListener('icegatheringstatechange', change);
            change();
        });
    }
    const description = connection.localDescription;
    if (!description?.sdp || (description.type !== 'offer' && description.type !== 'answer')) {
        throw new Error('Could not create a peer connection.');
    }
    if (!description.sdp.includes('a=candidate:')) {
        throw new Error('No network route was found. Check your connection or configure a TURN server.');
    }
    return { type: description.type, sdp: description.sdp };
}

export class LobbyConnection {
    private peers = new Map<string, Peer>();
    private stopped = false;
    private timer: number | undefined;
    private joinTimeout: number | undefined;

    private constructor(
        readonly code: string,
        private readonly token: string,
        private readonly role: 'host' | 'player',
        private readonly peerId: string,
        private readonly callbacks: Callbacks
    ) {}

    static async host(callbacks: Callbacks): Promise<LobbyConnection> {
        iceServers();
        const result = await request<{ code: string; token: string }>('/api/lobbies', { method: 'POST' });
        const lobby = new LobbyConnection(result.code, result.token, 'host', 'host', callbacks);
        lobby.poll();
        return lobby;
    }

    static async join(code: string, playerId: string, displayName: string, avatarId: AvatarId, callbacks: Callbacks): Promise<LobbyConnection> {
        iceServers();
        const result = await request<{ peerId: string; token: string }>(`/api/lobbies/${encodeURIComponent(code)}/players`, {
            method: 'POST', body: JSON.stringify({ playerId, displayName, avatarId })
        });
        const lobby = new LobbyConnection(code, result.token, 'player', result.peerId, callbacks);
        lobby.joinTimeout = window.setTimeout(() => {
            lobby.fail(new Error('Connecting to the host timed out. Leave and try again.'));
            callbacks.onClose('host');
        }, 60000);
        lobby.poll();
        return lobby;
    }

    private poll(): void {
        if (this.stopped) return;
        void request<{ messages: SignalMessage[] }>(`/api/lobbies/${encodeURIComponent(this.code)}/messages`, {}, this.token)
            .then(({ messages }) => {
                if (this.stopped) return;
                for (const message of messages) {
                    void this.handle(message).catch((error: unknown) => { this.peerFailure(message.from, error); });
                }
                this.timer = window.setTimeout(() => { this.poll(); }, 1000);
            })
            .catch((error: unknown) => { this.fail(error); });
    }

    private fail(error: unknown): void {
        if (!this.stopped) this.callbacks.onError(error instanceof Error ? error.message : 'The lobby connection failed.');
    }

    private peerFailure(id: string, error: unknown): void {
        if (this.stopped) return;
        if (this.role === 'player' && this.joinTimeout !== undefined) clearTimeout(this.joinTimeout);
        const text = error instanceof Error ? error.message : 'The peer connection failed.';
        this.fail(error);
        if (this.role === 'host') {
            void request(`/api/lobbies/${encodeURIComponent(this.code)}/messages`, {
                method: 'POST', body: JSON.stringify({ to: id, error: text.slice(0, 200) })
            }, this.token).catch((signalError: unknown) => { this.fail(signalError); });
        }
        this.removePeer(id, false);
    }

    private makePeer(id: string, playerId?: string, displayName?: string, avatarId?: string): Peer {
        const connection = new RTCPeerConnection({ iceServers: iceServers() });
        const peer: Peer = { connection };
        this.peers.set(id, peer);
        peer.timeout = window.setTimeout(() => { this.peerFailure(id, new Error('Peer connection timed out. Check your network or try again.')); }, 45000);
        const attach = (channel: RTCDataChannel): void => {
            peer.channel = channel;
            channel.onopen = () => {
                if (peer.timeout !== undefined) clearTimeout(peer.timeout);
                if (this.joinTimeout !== undefined) clearTimeout(this.joinTimeout);
                this.callbacks.onOpen(id, playerId, displayName, avatarId);
            };
            channel.onmessage = (event: MessageEvent<unknown>) => {
                try {
                    if (typeof event.data !== 'string' || event.data.length > 100000) throw new Error('Invalid peer message.');
                    this.callbacks.onData(id, JSON.parse(event.data) as unknown);
                } catch (error) { this.fail(error); }
            };
            channel.onclose = () => { this.removePeer(id); };
        };
        connection.onconnectionstatechange = () => {
            if (connection.connectionState === 'failed') this.peerFailure(id, new Error('Peer connection failed. Check your network or configure a TURN server.'));
            else if (connection.connectionState === 'closed') this.removePeer(id);
        };
        if (this.role === 'host') attach(connection.createDataChannel('tournament'));
        else connection.ondatachannel = (event) => { attach(event.channel); };
        return peer;
    }

    private removePeer(id: string, notifyServer = true): void {
        const peer = this.peers.get(id);
        if (!peer) return;
        this.peers.delete(id);
        if (peer.timeout !== undefined) clearTimeout(peer.timeout);
        peer.channel?.close();
        peer.connection.close();
        if (!this.stopped) this.callbacks.onClose(id);
        if (this.role === 'host' && !this.stopped && notifyServer) {
            void request(`/api/lobbies/${encodeURIComponent(this.code)}/players/${encodeURIComponent(id)}`, { method: 'DELETE' }, this.token)
                .catch((error: unknown) => { this.fail(error); });
        }
    }

    private async handle(message: SignalMessage): Promise<void> {
        if (this.stopped) return;
        if (message.type === 'leave' && this.role === 'host') {
            this.removePeer(message.from, false);
        } else if (message.type === 'error' && this.role === 'player' && message.from === 'host') {
            if (this.joinTimeout !== undefined) clearTimeout(this.joinTimeout);
            this.fail(new Error(message.error));
            const hadPeer = this.peers.has('host');
            this.removePeer('host');
            if (!hadPeer) this.callbacks.onClose('host');
        } else if (message.type === 'join' && this.role === 'host') {
            const peer = this.makePeer(message.from, message.playerId, message.displayName, message.avatarId);
            await peer.connection.setLocalDescription(await peer.connection.createOffer());
            const description = await localDescription(peer.connection);
            await this.signal(message.from, description);
        } else if (message.type === 'signal' && this.role === 'player' && message.from === 'host' && message.description.type === 'offer') {
            const peer = this.makePeer('host');
            await peer.connection.setRemoteDescription(message.description);
            await peer.connection.setLocalDescription(await peer.connection.createAnswer());
            await this.signal('host', await localDescription(peer.connection));
        } else if (message.type === 'signal' && this.role === 'host' && message.description.type === 'answer') {
            const peer = this.peers.get(message.from);
            if (peer) await peer.connection.setRemoteDescription(message.description);
        }
    }

    private async signal(to: string, description: Description): Promise<void> {
        await request(`/api/lobbies/${encodeURIComponent(this.code)}/messages`, {
            method: 'POST', body: JSON.stringify({ to, description })
        }, this.token);
    }

    send(peerId: string, data: unknown): void {
        const channel = this.peers.get(peerId)?.channel;
        if (channel?.readyState !== 'open') throw new Error('The player is not connected.');
        channel.send(JSON.stringify(data));
    }

    broadcast(data: unknown): void {
        for (const peer of this.peers.values()) {
            if (peer.channel?.readyState === 'open') peer.channel.send(JSON.stringify(data));
        }
    }

    broadcastToPeers(dataForPeer: (peerId: string) => unknown): void {
        for (const [id, peer] of this.peers) {
            if (peer.channel?.readyState !== 'open') continue;
            const data = dataForPeer(id);
            if (data !== undefined) peer.channel.send(JSON.stringify(data));
        }
    }

    disconnect(peerId: string): void {
        this.removePeer(peerId);
    }

    async close(): Promise<void> {
        this.stopped = true;
        if (this.timer !== undefined) clearTimeout(this.timer);
        if (this.joinTimeout !== undefined) clearTimeout(this.joinTimeout);
        for (const id of this.peers.keys()) this.removePeer(id);
        const path = this.role === 'host' ? '' : `/players/${encodeURIComponent(this.peerId)}`;
        await request(`/api/lobbies/${encodeURIComponent(this.code)}${path}`, { method: 'DELETE' }, this.token);
    }
}
