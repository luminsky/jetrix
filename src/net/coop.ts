import type { Weapon } from '../config/weapons';

export type Role = 'host' | 'guest';
export interface PilotInput { x: number; y: number; gun: Weapon; fire: boolean; held?: boolean; }

interface ResumeTicket { code: string; token: string; }
interface Result { type: 'finish'; score: number; wave: number; saved: boolean; }

export type RoomEvent<World> =
    | { type: 'room'; code: string; names: string[]; connected: boolean; role?: Role; token?: string }
    | { type: 'start'; names: string[] }
    | { type: 'resumed'; active: boolean; finishing: boolean; names: string[]; paused: boolean; world?: World; result?: Result }
    | { type: 'peer'; connected: boolean }
    | { type: 'reconnecting' }
    | ({ type: 'input' } & PilotInput)
    | { type: 'snapshot'; world: World }
    | { type: 'pause'; paused: boolean }
    | Result
    | { type: 'closed' | 'error'; message: string };

const storageKey = 'jetrix.guest-room.v1';

export class CoopClient<World> {
    private socket?: WebSocket;
    private ticket?: ResumeTicket;
    private reconnectUntil = 0;
    private retry?: number;
    private connectionTimeout?: number;

    constructor(private receive: (event: RoomEvent<World>) => void) {}

    enter(type: 'create' | 'join', name: string, code: string) {
        if (!this.socket && !this.ticket) this.connect({ type, name, code });
    }

    restoreGuest() {
        if (this.socket || this.ticket) return;
        try {
            const ticket = JSON.parse(sessionStorage.getItem(storageKey) || 'null') as ResumeTicket | null;
            if (!ticket || !/^[A-F0-9]{6}$/.test(ticket.code) || !/^[a-f0-9]{48}$/.test(ticket.token)) return;
            this.ticket = ticket;
        } catch { return; }
        this.receive({ type: 'reconnecting' });
        this.connect({ type: 'resume', ...this.ticket });
    }

    private connect(first: { type: string; [key: string]: unknown }) {
        const url = new URL('/coop', location.href);
        url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
        const socket = new WebSocket(url);
        this.socket = socket;
        this.watch(socket, 6000);
        socket.addEventListener('open', () => {
            if (this.socket === socket) this.send(first);
        });
        socket.addEventListener('message', event => {
            if (this.socket !== socket) return;
            let message: RoomEvent<World> | { type: 'heartbeat' };
            try { message = JSON.parse(event.data); } catch { return; }
            if (!message || typeof message !== 'object') return;
            this.watch(socket, 22000);
            if (message.type === 'heartbeat') return;
            if (message.type === 'room' && message.role && message.token) {
                this.ticket = { code: message.code, token: message.token };
                this.reconnectUntil = 0;
                if (message.role === 'guest') {
                    try { sessionStorage.setItem(storageKey, JSON.stringify(this.ticket)); } catch { /* in-memory retry still works */ }
                }
            }
            if (message.type === 'closed') this.close();
            this.receive(message);
        });
        socket.addEventListener('close', () => this.lost(socket));
    }

    private watch(socket: WebSocket, timeout: number) {
        window.clearTimeout(this.connectionTimeout);
        this.connectionTimeout = window.setTimeout(() => {
            this.lost(socket);
            socket.close();
        }, timeout);
    }

    private lost(socket: WebSocket) {
        if (this.socket !== socket) return;
        this.socket = undefined;
        window.clearTimeout(this.connectionTimeout);
        if (!this.ticket) return this.receive({ type: 'closed', message: 'Co-op connection closed.' });
        if (!this.reconnectUntil) {
            this.reconnectUntil = Date.now() + 70000;
            this.receive({ type: 'reconnecting' });
        }
        if (Date.now() >= this.reconnectUntil) {
            this.close();
            return this.receive({ type: 'closed', message: 'Could not reconnect to the room.' });
        }
        this.retry = window.setTimeout(() => {
            if (this.ticket) this.connect({ type: 'resume', ...this.ticket });
        }, 1400);
    }

    send(message: { type: string; [key: string]: unknown }) {
        if (this.socket?.readyState !== WebSocket.OPEN) return;
        if ((message.type === 'snapshot' || message.type === 'input') && !message.fire &&
            this.socket.bufferedAmount >= 128 * 1024) return;
        this.socket.send(JSON.stringify(message));
    }

    close() {
        this.disconnect();
        try { sessionStorage.removeItem(storageKey); } catch { /* nothing to clear */ }
    }

    // A guest can resume after a reload using the ticket in session storage.
    disconnect() {
        const socket = this.socket;
        this.socket = undefined;
        this.ticket = undefined;
        this.reconnectUntil = 0;
        window.clearTimeout(this.retry);
        window.clearTimeout(this.connectionTimeout);
        socket?.close();
    }
}
