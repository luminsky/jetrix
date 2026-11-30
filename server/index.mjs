import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { openSqliteStore } from './async-sqlite-store.mjs';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const database = process.env.JETRIX_DB ?? fileURLToPath(new URL('./data/jetrix.sqlite', import.meta.url));
const storeModule = process.env.JETRIX_STORE_MODULE;
const store = storeModule
    ? await (await import(pathToFileURL(resolve(storeModule)).href)).createStore()
    : await openSqliteStore(database);
const coopEnabled = process.env.COOP_ENABLED !== '0';
const port = Number(process.env.PORT ?? 4200);
const host = process.env.HOST ?? '127.0.0.1';
const mime = {
    '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
    '.png': 'image/png', '.wav': 'audio/wav', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon',
    '.txt': 'text/plain; charset=utf-8', '.map': 'application/json',
};

const limitWindow = new Map();
const prune = setInterval(() => {
    for (const [key, value] of limitWindow) if (Date.now() - value.start >= 60000) limitWindow.delete(key);
}, 60000);
prune.unref();

function json(res, status, body) {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(JSON.stringify(body));
}

function sameOrigin(req) {
    if (!req.headers.origin) return true;
    try {
        const origin = new URL(req.headers.origin);
        return process.env.PUBLIC_ORIGIN ? origin.origin === process.env.PUBLIC_ORIGIN : origin.host === req.headers.host;
    } catch { return false; }
}

async function body(req) {
    if (!String(req.headers['content-type']).startsWith('application/json')) return;
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
        size += chunk.length;
        if (size > 4096) {
            // Drain excess data without storing it.
            continue;
        }
        chunks.push(chunk);
    }
    if (size > 4096) return;
    try { return JSON.parse(Buffer.concat(chunks)); } catch { return; }
}

async function saveResult(result) {
    await store.save({ ...result, completedAt: Date.now() });
}

const server = createServer(async (req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    try {
        const url = new URL(req.url, 'http://localhost');
        if (url.pathname === '/api/config' && req.method === 'GET') return json(res, 200, { coop: coopEnabled });
        if (url.pathname === '/api/leaderboard') {
            if (req.method === 'GET') {
                const mode = url.searchParams.get('mode') ?? 'solo';
                if (mode !== 'solo' && mode !== 'coop') return json(res, 400, { error: 'Invalid ranking mode.' });
                return json(res, 200, { results: await store.list(mode, 10) });
            }
            if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed.' });
            if (!sameOrigin(req)) return json(res, 403, { error: 'Invalid origin.' });

            // The tunnel may share an address across users, so use a generous prototype limit.
            const key = req.socket.remoteAddress ?? 'local';
            const now = Date.now();
            let rate = limitWindow.get(key);
            if (!rate || now - rate.start >= 60000) {
                rate = { start: now, count: 0 };
                limitWindow.set(key, rate);
            }
            if (++rate.count > 60) return json(res, 429, { error: 'Too many submissions.' });
            const entry = await body(req);
            const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
            if (!name || name.length > 24 || !/^[a-zA-Z0-9-]{16,64}$/.test(String(entry?.id ?? '')) ||
                typeof entry.id !== 'string' || !Number.isSafeInteger(entry.score) || entry.score < 0 ||
                entry.score > 10000000 || !Number.isSafeInteger(entry.wave) || entry.wave < 1 || entry.wave > 10000) {
                return json(res, 400, { error: 'Invalid result.' });
            }
            await saveResult({ id: 'solo-' + entry.id, mode: 'solo', name, score: entry.score, wave: entry.wave });
            return json(res, 200, { ok: true });
        }

        if (url.pathname.startsWith('/api/') || url.pathname === '/coop') return json(res, 404, { error: 'Not found.' });
        if (req.method !== 'GET' && req.method !== 'HEAD') return json(res, 405, { error: 'Method not allowed.' });
        const asset = resolve(dist, '.' + decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname));
        if (!asset.startsWith(resolve(dist) + sep)) return json(res, 404, { error: 'Not found.' });
        const file = await stat(asset).catch(() => undefined);
        if (!file?.isFile()) return json(res, 404, { error: 'Not found. Build Jetrix with npm run build.' });
        res.writeHead(200, {
            'Content-Type': mime[extname(asset).toLowerCase()] ?? 'application/octet-stream',
            'Content-Length': file.size,
            'Cache-Control': /\.[a-f0-9]{12,}\./i.test(asset) ? 'public, max-age=31536000, immutable' : 'no-cache',
        });
        if (req.method === 'HEAD') return res.end();
        const stream = createReadStream(asset);
        stream.on('error', () => res.destroy());
        stream.pipe(res);
    } catch (error) {
        if (error instanceof URIError) return json(res, 400, { error: 'Invalid URL.' });
        console.error(error);
        if (!res.headersSent) json(res, 500, { error: 'Server error.' });
        else res.destroy();
    }
});
const closeRooms = coopEnabled
    ? (await import('./rooms.mjs')).attachRooms(server, { publicOrigin: process.env.PUBLIC_ORIGIN, saveResult })
    : undefined;
server.listen(port, host, () => console.log(`Jetrix at http://${host}:${server.address().port} · co-op ${coopEnabled ? 'on' : 'off'}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => {
    closeRooms?.();
    server.close(() => store.close?.());
});
