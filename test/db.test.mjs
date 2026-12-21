import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDb } from '../src/db.mjs';
import { writeStandings } from '../src/output.mjs';
import { toGame } from '../src/mjsoul.mjs';
import { normalizeTournaments } from '../src/config.mjs';

const seats = [{ seat: 0, account_id: 11, nickname: 'East' }, { seat: 1, account_id: 12, nickname: 'South' },
               { seat: 2, account_id: 13, nickname: 'West' }, { seat: 3, account_id: 14, nickname: 'North' }];
const record = (uuid, end, players) => ({ uuid, start_time: end - 100, end_time: end, accounts: seats, result: { players } });
const read = f => JSON.parse(readFileSync(f, 'utf8'));

function setup(config) {
    const dir = mkdtempSync(join(tmpdir(), 'tracker-'));
    const db = openDb(join(dir, 'db.sqlite'));
    return { db, dir, cfg: { tournaments: normalizeTournaments(config), outDir: join(dir, 'out') } };
}

test('two tournaments in one database get separate standings and an index', () => {
    const { db, dir, cfg } = setup({ tournaments: [5, { id: 7, streakLength: 2 }] });
    // tournament 5: 15/5 uma from 25,000 (server scores agree)
    db.insertGame(5, toGame(record('a1', 200, [{ seat: 2, part_point_1: 41000, total_point: 31000 }, { seat: 0, part_point_1: 30000, total_point: 10000 },
        { seat: 1, part_point_1: 19000, total_point: -11000 }, { seat: 3, part_point_1: 10000, total_point: -30000 }])));
    db.setMeta('rules:5', JSON.stringify({ players: 4, uma: [15, 5, -5, -15], startingPoints: 25000, returnPoints: 25000 }));
    db.setMeta('contestName:5', 'Five');
    // tournament 7: no rules stored, and the server's scores don't follow the defaults
    db.insertGame(7, toGame(record('b1', 300, [{ seat: 0, part_point_1: 40000, total_point: 50000 }, { seat: 1, part_point_1: 30000, total_point: 10000 },
        { seat: 2, part_point_1: 20000, total_point: -20000 }, { seat: 3, part_point_1: 10000, total_point: -40000 }])));
    const index = writeStandings(db, cfg);
    assert.deepEqual(index.map(t => [t.id, t.gameCount, t.check.mismatches]), [[5, 1, 0], [7, 1, 3]]);

    const list = read(join(cfg.outDir, 'tournaments.json')).tournaments;
    assert.deepEqual(list.map(t => [t.id, t.name, t.streakLength, t.file]), [[5, 'Five', 5, 'data/5.json'], [7, '', 2, 'data/7.json']]);
    // the front page's card details
    assert.deepEqual(list[0].uma, [15, 5, -5, -15]);
    assert.equal(list[0].lastGameAt, 200);
    assert.equal(list[1].leader, null); // nobody has 2 games yet

    const five = read(join(cfg.outDir, 'data', '5.json'));
    assert.equal(five.rulesSource, 'mahjongsoul');
    assert.deepEqual(five.scoreCheck, { checked: 4, mismatches: 0 });
    const west = five.players.find(p => p.nickname === 'West');
    assert.equal(west.current.games[0].score, 31);
    assert.equal(west.current.games[0].rank, 1);

    // with no overrides the game's own score is used, even where the rules disagree
    const seven = read(join(cfg.outDir, 'data', '7.json'));
    assert.equal(seven.rulesSource, 'default');
    assert.equal(seven.scoring.streakLength, 2);
    assert.equal(seven.players.find(p => p.nickname === 'East').current.games[0].score, 50);
    db.close();
});

test('a scoring override in config.json wins over the rules and the server scores', () => {
    const { db, cfg } = setup({ tournaments: [{ id: 5, scoring: { uma: [30, 10, -10, -30] } }] });
    db.insertGame(5, toGame(record('a1', 200, [{ seat: 0, part_point_1: 40000, total_point: 30000 }, { seat: 1, part_point_1: 30000, total_point: 10000 },
        { seat: 2, part_point_1: 20000, total_point: -10000 }, { seat: 3, part_point_1: 10000, total_point: -30000 }])));
    db.setMeta('rules:5', JSON.stringify({ players: 4, uma: [15, 5, -5, -15], startingPoints: 25000, returnPoints: 25000 }));
    writeStandings(db, cfg);
    const five = read(join(cfg.outDir, 'data', '5.json'));
    assert.equal(five.rulesSource, 'config');
    assert.equal(five.scores, 'calculated');
    assert.deepEqual(five.scoring.uma, [30, 10, -10, -30]);
    assert.equal(five.players.find(p => p.nickname === 'East').current.games[0].score, 45);
    db.close();
});

test('the old single contestId config still works', () => {
    const [t] = normalizeTournaments({ contestId: 635535, scoring: { streakLength: 4, returnPoints: 30000 } });
    assert.deepEqual(t, { id: 635535, streakLength: null, defaultStreak: 4, overrides: { returnPoints: 30000 } });
});

test("a tournament's own best-N-in-a-row rule sets N unless config.json sets one for it", () => {
    const { db, cfg } = setup({ tournaments: [5, { id: 7, streakLength: 4 }, 9], streakLength: 5 });
    const rules = { players: 4, uma: [15, 5, -5, -15], startingPoints: 25000, returnPoints: 25000, rankRule: 13, streakLength: 3, game: { bust: false } };
    db.setMeta('rules:5', JSON.stringify(rules));
    db.setMeta('rules:7', JSON.stringify(rules));
    writeStandings(db, cfg);
    const list = read(join(cfg.outDir, 'tournaments.json')).tournaments;
    assert.deepEqual(list.map(t => [t.id, t.streakLength]), [[5, 3], [7, 4], [9, 5]]);
    const five = read(join(cfg.outDir, 'data', '5.json'));
    assert.equal(five.scoring.streakLength, 3);
    assert.equal(five.scoring.rankRule, undefined);
    assert.equal(five.scoring.game, undefined);
    assert.deepEqual(five.rules, { bust: false, players: 4, ranking: { kind: 'series', games: 3 } });
    assert.equal(five.rulesSource, 'mahjongsoul');
    db.close();
});

test('each tournament shows its own last check time; one never checked shows none', () => {
    const { db, cfg } = setup({ tournaments: [5, 7] });
    db.setMeta('checkedAt:5', '2026-12-18T19:00:00.000Z');
    writeStandings(db, cfg);
    const list = read(join(cfg.outDir, 'tournaments.json')).tournaments;
    assert.deepEqual(list.map(x => x.updatedAt), ['2026-12-18T19:00:00.000Z', null]);
    assert.equal(read(join(cfg.outDir, 'data', '5.json')).updatedAt, '2026-12-18T19:00:00.000Z');
    assert.equal(read(join(cfg.outDir, 'data', '7.json')).updatedAt, null);
    // rewriting the files (as every run does) doesn't move a tournament's time; only a check does
    writeStandings(db, cfg);
    assert.equal(read(join(cfg.outDir, 'tournaments.json')).tournaments[0].updatedAt, '2026-12-18T19:00:00.000Z');
    db.close();
});
