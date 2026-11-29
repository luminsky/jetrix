import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/**
 * Leaderboard store contract, independent of HTTP and WebSockets.
 * list(mode, limit) returns Result[]; save(result) is idempotent by result.id.
 * Both methods may return promises. A new driver only replaces this adapter.
 */
export function createSqliteStore(filename) {
    if (filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
    const db = new DatabaseSync(filename);
    db.exec(`
        PRAGMA journal_mode = WAL;
        PRAGMA busy_timeout = 5000;
        CREATE TABLE IF NOT EXISTS leaderboard (
            id TEXT PRIMARY KEY,
            mode TEXT NOT NULL CHECK (mode IN ('solo', 'coop')),
            name TEXT NOT NULL,
            score INTEGER NOT NULL CHECK (score >= 0),
            wave INTEGER NOT NULL CHECK (wave >= 1),
            completed_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS leaderboard_rank
            ON leaderboard (mode, score DESC, completed_at ASC, id ASC);
    `);
    const list = db.prepare(`
        SELECT name, score, wave, completed_at AS completedAt
        FROM leaderboard WHERE mode = ?
        ORDER BY score DESC, completed_at ASC, id ASC LIMIT ?
    `);
    const save = db.prepare(`
        INSERT INTO leaderboard (id, mode, name, score, wave, completed_at)
        VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING
    `);
    return {
        list(mode, limit) { return list.all(mode, limit); },
        save(result) { save.run(result.id, result.mode, result.name, result.score, result.wave, result.completedAt); },
        close() { db.close(); },
    };
}
