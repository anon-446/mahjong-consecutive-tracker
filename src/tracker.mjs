// Always-on fetcher: checks the tournament for finished games every pollSeconds,
// saves new ones to SQLite and rewrites public/data.json.
//
//   node src/tracker.mjs           run forever
//   node src/tracker.mjs --once    check once and exit
//   node src/tracker.mjs --build   only rewrite data.json from the database (no login)
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';
import { openDb } from './db.mjs';
import { writeStandings } from './output.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = loadConfig(root);
const args = new Set(process.argv.slice(2));
const log = (...a) => console.error(new Date().toISOString(), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));

if (!cfg.contestId) {
    console.error('Set contestId in config.json (or CONTEST_ID) to the tournament ID shown in the game.');
    process.exit(2);
}
const db = openDb(cfg.dbPath);

if (args.has('--build')) {
    const data = writeStandings(db, cfg);
    log(`Wrote ${cfg.outFile}: ${data.gameCount} games, ${data.players.length} players.`);
    process.exit(0);
}

const { MjsClient } = await import('./mjsoul.mjs');
const client = new MjsClient(cfg, log);
let contest = null;
const MAX_PAGES = 200;

// Fetch pages (newest first) until we reach a game we already have.
async function poll() {
    if (!client.connected) {
        await client.connect();
        contest = null;
    }
    if (!contest) {
        contest = await client.contest(cfg.contestId);
        db.setMeta('contestName', contest.name);
        log(`Tournament ${cfg.contestId}: ${contest.name || '(no name)'}`);
    }
    let added = 0;
    let lastIndex = 0;
    let pages = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
        pages++;
        const { nextIndex, games } = await client.gameRecords(contest.uniqueId, lastIndex);
        let reachedKnown = false;
        for (const game of games) {
            if (db.hasGame(game.uuid)) { reachedKnown = true; continue; }
            if (!game.results.length) continue; // not finished
            db.insertGame(cfg.contestId, game);
            added++;
        }
        if (reachedKnown || !games.length || !nextIndex || nextIndex === lastIndex) break;
        lastIndex = nextIndex;
        await sleep(1500); // stay gentle while backfilling
    }
    if (added) log(`Fetched ${pages} page(s) of game records.`);
    return added;
}

let first = true;
let failures = 0;
for (;;) {
    const started = Date.now();
    try {
        const added = await poll();
        failures = 0;
        // rewritten every run so the page's "last updated" shows the last successful check
        const data = writeStandings(db, cfg);
        if (added || first) log(`${added} new game(s); ${data.gameCount} games, ${data.players.length} players.`);
        first = false;
    } catch (err) {
        failures++;
        log('Check failed:', err.message);
        client.close();
        if (err.fatal) process.exit(1); // expired token: needs a person
    }
    if (args.has('--once')) break;
    // back off up to 10 minutes while the server keeps failing
    const wait = failures ? Math.min(600, cfg.pollSeconds * 2 ** (failures - 1)) * 1000 : cfg.pollSeconds * 1000;
    await sleep(Math.max(1000, wait - (Date.now() - started)));
}
client.close();
db.close();
process.exit(failures ? 1 : 0);
