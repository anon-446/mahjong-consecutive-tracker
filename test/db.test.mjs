import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db.mjs';
import { writeStandings } from '../src/output.mjs';
import { toGame } from '../src/mjsoul.mjs';
import { DEFAULT_SCORING } from '../src/config.mjs';

test('record -> database -> data.json', () => {
    const dir = mkdtempSync(join(tmpdir(), 'tracker-'));
    const db = openDb(join(dir, 'db.sqlite'));
    const rec = {
        uuid: '261218-abc', start_time: 100, end_time: 200,
        accounts: [{ seat: 0, account_id: 11, nickname: 'East' }, { seat: 1, account_id: 12, nickname: 'South' },
                   { seat: 2, account_id: 13, nickname: 'West' }, { seat: 3, account_id: 14, nickname: 'North' }],
        result: { players: [{ seat: 2, part_point_1: 41000, total_point: 31000 }, { seat: 0, part_point_1: 30000, total_point: 10000 },
                            { seat: 1, part_point_1: 19000, total_point: -11000 }, { seat: 3, part_point_1: 10000, total_point: -30000 }] },
    };
    const g = toGame(rec);
    db.insertGame(5, g);
    assert.equal(db.hasGame('261218-abc'), true);
    const cfg = { contestId: 5, scoring: DEFAULT_SCORING, outFile: join(dir, 'out', 'data.json') };
    writeStandings(db, cfg);
    const data = JSON.parse(readFileSync(cfg.outFile, 'utf8'));
    assert.equal(data.gameCount, 1);
    const west = data.players.find(p => p.nickname === 'West');
    assert.equal(west.current.games[0].score, 31);
    assert.equal(west.current.games[0].rank, 1);
    db.close();
});
