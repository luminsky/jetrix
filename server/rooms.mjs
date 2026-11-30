import { randomBytes, randomUUID } from 'node:crypto';
import { WebSocket, WebSocketServer } from 'ws';

const reconnectWindow = 60000;

export function attachRooms(server, { publicOrigin, saveResult }) {
    const sockets = new WebSocketServer({ noServer: true, maxPayload: 128 * 1024, perMessageDeflate: false });
    const rooms = new Map();
    const members = room => [room.host, room.guest].filter(Boolean);
    const names = room => members(room).map(member => member.name);
    const connected = room => Boolean(room.host.socket && room.guest?.socket);
    const send = (ws, event) => {
        if (ws?.readyState !== WebSocket.OPEN) return;
        if ((event.type === 'snapshot' || event.type === 'input') && ws.bufferedAmount >= 256 * 1024) return;
        ws.send(JSON.stringify(event));
    };
    const broadcast = (room, event) => {
        for (const member of members(room)) send(member.socket, event);
    };
    const roomState = room => ({ type: 'room', code: room.code, names: names(room), connected: connected(room) });
    const notifyPresence = room => broadcast(room, { type: 'peer', connected: connected(room) });

    function destroyRoom(room, message, except) {
        if (rooms.get(room.code) !== room) return;
        rooms.delete(room.code);
        for (const member of members(room)) {
            clearTimeout(member.expire);
            if (!member.socket) continue;
            member.socket.room = undefined;
            if (member.socket !== except) send(member.socket, { type: 'closed', message });
        }
    }

    function bind(room, member, ws) {
        clearTimeout(member.expire);
        if (member.socket) {
            member.socket.room = undefined;
            member.socket.close();
        }
        member.socket = ws;
        ws.room = room;
        ws.member = member;
        send(ws, { ...roomState(room), role: member.role, token: member.token });
    }

    function reserve(room, member) {
        member.socket = undefined;
        notifyPresence(room);
        member.expire = setTimeout(() => {
            destroyRoom(room, 'Reconnect window expired. The room has closed.');
        }, reconnectWindow);
        member.expire.unref();
    }

    const newMember = (role, name) => ({ role, name: name.trim(), token: randomBytes(24).toString('hex') });
    const validName = value => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= 24;

    server.on('upgrade', (req, socket, head) => {
        if (req.url !== '/coop' || !req.headers.origin || sockets.clients.size >= 50) return socket.destroy();
        let origin;
        try { origin = new URL(req.headers.origin); } catch { return socket.destroy(); }
        if (publicOrigin ? origin.origin !== publicOrigin : origin.host !== req.headers.host) return socket.destroy();
        sockets.handleUpgrade(req, socket, head, ws => sockets.emit('connection', ws));
    });

    sockets.on('connection', ws => {
        ws.alive = true;
        ws.on('error', () => {});
        ws.on('pong', () => { ws.alive = true; });
        ws.on('close', () => {
            if (ws.room && ws.member.socket === ws) reserve(ws.room, ws.member);
        });
        let rateAt = Date.now();
        let streamCount = 0;
        let controlCount = 0;

        ws.on('message', async (raw, binary) => {
            if (binary) return;
            const now = Date.now();
            if (now - rateAt >= 1000) {
                rateAt = now;
                streamCount = 0;
                controlCount = 0;
            }
            let message;
            try { message = JSON.parse(raw.toString()); } catch { return; }
            if (!message || typeof message !== 'object') return;
            const stream = message.type === 'input' || message.type === 'snapshot';
            if (stream ? ++streamCount > 70 : ++controlCount > 20) return;
            const fail = text => send(ws, { type: 'error', message: text });
            let room = ws.room;

            if (message.type === 'resume') {
                if (room || typeof message.code !== 'string' || typeof message.token !== 'string') return;
                room = rooms.get(message.code);
                const member = room && members(room).find(candidate => candidate.token === message.token);
                if (!member) return send(ws, { type: 'closed', message: 'The saved room is no longer available.' });
                bind(room, member, ws);
                send(ws, { type: 'resumed', active: Boolean(room.matchId && !room.finishing),
                    finishing: Boolean(room.finishing), names: names(room), paused: room.paused === true,
                    world: member.role === 'guest' ? room.world : undefined, result: room.result });
                notifyPresence(room);
                return;
            }

            if (message.type === 'create' || message.type === 'join') {
                if (room || !validName(message.name)) return fail('Enter a valid pilot name.');
                if (message.type === 'create') {
                    if (rooms.size >= 24) return fail('All rooms are busy. Try again shortly.');
                    let code;
                    do { code = randomBytes(3).toString('hex').toUpperCase(); } while (rooms.has(code));
                    room = { code, host: newMember('host', message.name) };
                    rooms.set(code, room);
                    return bind(room, room.host, ws);
                }
                if (typeof message.code !== 'string' || !/^[A-F0-9]{6}$/.test(message.code)) {
                    return fail('Enter a six-character room code.');
                }
                room = rooms.get(message.code);
                if (!room || room.guest || !room.host.socket) return fail('Room not found or full.');
                room.guest = newMember('guest', message.name);
                bind(room, room.guest, ws);
                return send(room.host.socket, roomState(room));
            }

            if (!room) return;
            if (message.type === 'leave') return destroyRoom(room, 'The other pilot left the room.', ws);
            const host = ws === room.host.socket;
            if (message.type === 'start' && host && connected(room) && !room.matchId) {
                room.matchId = randomUUID();
                room.result = undefined;
                room.world = undefined;
                room.paused = false;
                return broadcast(room, { type: 'start', names: names(room) });
            }
            if (!room.matchId || room.finishing) return;
            if (message.type === 'input' && !host && connected(room) && !room.paused) {
                const { x, y, gun, fire } = message;
                if (Number.isFinite(x) && x >= 0 && x <= 1 && Number.isFinite(y) && y >= 0 && y <= 1 &&
                    ['laser', 'plasma', 'tesla'].includes(gun)) send(room.host.socket, { type: 'input', x, y, gun, fire: fire === true, held: message.held === true });
                return;
            }
            if (message.type === 'snapshot' && host && message.world && typeof message.world === 'object') {
                room.world = message.world;
                return send(room.guest?.socket, { type: 'snapshot', world: room.world });
            }
            if (message.type === 'pause' && host) {
                room.paused = message.paused === true;
                return send(room.guest?.socket, { type: 'pause', paused: room.paused });
            }
            if (message.type === 'finish' && host) {
                const { score, wave } = message;
                if (!Number.isSafeInteger(score) || score < 0 || score > 10000000 ||
                    !Number.isSafeInteger(wave) || wave < 1 || wave > 10000) return;
                room.finishing = true;
                let saved = true;
                let deadline;
                try {
                    const save = saveResult({ id: room.matchId, mode: 'coop', name: names(room).join(' + '), score, wave });
                    const timeout = new Promise((_, reject) => {
                        deadline = setTimeout(() => reject(new Error('Leaderboard save timed out')), 8000);
                    });
                    await Promise.race([save, timeout]);
                } catch (error) {
                    saved = false;
                    console.error('Could not save co-op result', error);
                } finally {
                    clearTimeout(deadline);
                }
                if (rooms.get(room.code) !== room) return;
                room.matchId = undefined;
                room.finishing = false;
                room.result = { type: 'finish', score, wave, saved };
                broadcast(room, room.result);
            }
        });
    });

    const heartbeat = setInterval(() => {
        for (const ws of sockets.clients) {
            if (!ws.alive) { ws.terminate(); continue; }
            ws.alive = false;
            ws.ping();
            send(ws, { type: 'heartbeat' });
        }
    }, 8000);
    heartbeat.unref();
    return () => {
        clearInterval(heartbeat);
        for (const room of rooms.values()) destroyRoom(room, 'The server is restarting.');
        for (const ws of sockets.clients) ws.terminate();
        sockets.close();
    };
}
