// SQLite storage, using Node's built-in node:sqlite (Node 22.13+; no packages).
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, rmSync } from 'node:fs';
import { dirname } from 'node:path';

export function openDb(path) {
    mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);
    db.exec(`
        PRAGMA journal_mode = WAL;
        CREATE TABLE IF NOT EXISTS games (
            uuid TEXT PRIMARY KEY,
            contest_id INTEGER NOT NULL,
            start_time INTEGER,
            end_time INTEGER,
            fetched_at INTEGER
        );
        CREATE TABLE IF NOT EXISTS results (
            uuid TEXT NOT NULL REFERENCES games(uuid),
            seat INTEGER NOT NULL,
            account_id INTEGER NOT NULL,   -- 0 for AI seats
            nickname TEXT,
            points INTEGER NOT NULL,       -- final raw points
            server_total_point INTEGER,    -- Mahjong Soul's own contest score, kept for checking
            PRIMARY KEY (uuid, seat)
        );
        CREATE INDEX IF NOT EXISTS results_account ON results(account_id);
        CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
    `);
    const has = db.prepare('SELECT 1 FROM games WHERE uuid = ?');
    const addGame = db.prepare('INSERT INTO games (uuid, contest_id, start_time, end_time, fetched_at) VALUES (?, ?, ?, ?, ?)');
    const addResult = db.prepare(`INSERT INTO results (uuid, seat, account_id, nickname, points, server_total_point)
        VALUES (?, ?, ?, ?, ?, ?)`);
    const getMeta = db.prepare('SELECT value FROM meta WHERE key = ?');
    const setMeta = db.prepare('INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');

    return {
        hasGame: uuid => !!has.get(uuid),
        // game: { uuid, startTime, endTime, results: [{ seat, accountId, nickname, points, serverTotalPoint }] }
        insertGame(contestId, game) {
            db.exec('BEGIN');
            try {
                addGame.run(game.uuid, contestId, game.startTime, game.endTime, Date.now());
                for (const r of game.results)
                    addResult.run(game.uuid, r.seat, r.accountId, r.nickname ?? null, r.points, r.serverTotalPoint ?? null);
                db.exec('COMMIT');
            } catch (e) {
                db.exec('ROLLBACK');
                throw e;
            }
        },
        games(contestId) {
            const rows = db.prepare(`SELECT g.uuid, g.start_time, g.end_time, r.seat, r.account_id, r.nickname, r.points, r.server_total_point
                FROM games g JOIN results r ON r.uuid = g.uuid WHERE g.contest_id = ? ORDER BY g.end_time, g.uuid, r.seat`)
                .all(contestId);
            const out = new Map();
            for (const row of rows) {
                let g = out.get(row.uuid);
                if (!g) out.set(row.uuid, g = { uuid: row.uuid, startTime: row.start_time, endTime: row.end_time, results: [] });
                g.results.push({ seat: row.seat, accountId: row.account_id, nickname: row.nickname, points: row.points,
                    serverTotalPoint: row.server_total_point });
            }
            return [...out.values()];
        },
        meta: key => getMeta.get(key)?.value ?? null,
        setMeta: (key, value) => setMeta.run(key, String(value)),
        // a consistent copy of the whole database in one file (the live one keeps a WAL beside it)
        snapshot(path) {
            rmSync(path, { force: true });
            db.prepare('VACUUM INTO ?').run(path);
        },
        close: () => db.close(),
    };
}
