// Always-on fetcher: checks each tournament for finished games every pollSeconds, saves new
// ones to SQLite and rewrites the standings in public/.
//
//   node src/tracker.mjs           run forever
//   node src/tracker.mjs --once    check once and exit
//   node src/tracker.mjs --build   only rewrite the standings from the database (no login)
//
// With PUBLISH_REPO and PUBLISH_TOKEN set (as in the Docker image), each successful check also
// saves the database and standings to the repo's data branch and asks for a site deploy, and a
// fresh disk starts from the database on that branch. See src/publish.mjs.
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadConfig } from './config.mjs';
import { openDb } from './db.mjs';
import { writeStandings } from './output.mjs';
import { dataFiles, publish, restoreDb } from './publish.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = loadConfig(root);
const args = new Set(process.argv.slice(2));
const log = (...a) => console.error(new Date().toISOString(), ...a);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PAUSE = 1500; // between requests while paging, and between tournaments

if (!cfg.tournaments.length) {
    console.error('List the tournament IDs shown in the game under "tournaments" in config.json (or set CONTEST_ID).');
    process.exit(2);
}
const publishing = cfg.publish && !args.has('--build');
if (publishing && !existsSync(cfg.dbPath)) {
    let found;
    try {
        found = await restoreDb(cfg.publish, cfg.dbPath);
    } catch (err) {
        log('Could not read the database from GitHub:', err.message); // exit and let the host restart us
        process.exit(1);
    }
    log(found ? `Restored the database from ${cfg.publish.repo}@${cfg.publish.branch}.`
        : `No database on ${cfg.publish.repo}@${cfg.publish.branch} yet; starting a new one.`);
}
const db = openDb(cfg.dbPath);

// Save the database and standings to GitHub; a failure is logged and retried next check.
async function publishNow() {
    const snap = cfg.dbPath + '.snapshot';
    try {
        db.snapshot(snap);
        const sha = await publish(cfg.publish, dataFiles(snap, cfg.outDir), `Standings ${new Date().toISOString().slice(0, 16)}Z`);
        log(`Published standings to ${cfg.publish.repo}@${cfg.publish.branch} (${sha.slice(0, 7)}).`);
    } catch (err) {
        log('Publish failed:', err.message);
    }
}

function report(index, all) {
    for (const t of index) {
        const c = t.check;
        if (c.mismatches) {
            log(`Tournament ${t.id}: ${c.mismatches} of ${c.checked} scores differ from Mahjong Soul's own, e.g.`,
                c.examples.map(e => `${e.uuid} seat ${e.seat}: ${e.points} pts -> ours ${e.ours}, server ${e.server}`).join('; '));
        } else if (all) {
            log(`Tournament ${t.id} (${t.name || 'no name'}): ${t.gameCount} games, ${t.players} players; ` +
                `${c.checked} scores match Mahjong Soul's own.`);
        }
    }
}

if (args.has('--build')) {
    const index = writeStandings(db, cfg);
    report(index, true);
    log(`Wrote ${cfg.outDir}: ${index.length} tournament(s).`);
    process.exit(0);
}

const { MjsClient } = await import('./mjsoul.mjs');
const client = new MjsClient(cfg, log);
const contests = new Map(); // id -> { uniqueId, name }, for this connection
const MAX_PAGES = 200;

// Tournament name and rules, once per connection.
async function contestInfo(id) {
    if (contests.has(id)) return contests.get(id);
    const c = await client.contest(id);
    db.setMeta('contestName:' + id, c.name);
    await sleep(PAUSE);
    const rules = await client.rules(c.uniqueId);
    if (rules) {
        db.setMeta('rules:' + id, JSON.stringify(rules));
        log(`Tournament ${id}: ${c.name || '(no name)'}; ${rules.players} players, start ${rules.startingPoints}, ` +
            `return ${rules.returnPoints}, uma ${rules.uma.join('/')}`);
    } else {
        log(`Tournament ${id}: ${c.name || '(no name)'}; no rules in its settings, using defaults.`);
    }
    contests.set(id, c);
    return c;
}

// Fetch pages (newest first) until we reach a game we already have.
async function pollOne(id) {
    const contest = await contestInfo(id);
    let added = 0;
    let lastIndex = 0;
    let pages = 0;
    for (let page = 0; page < MAX_PAGES; page++) {
        pages++;
        await sleep(PAUSE);
        const { nextIndex, games } = await client.gameRecords(contest.uniqueId, lastIndex);
        let reachedKnown = false;
        for (const game of games) {
            if (db.hasGame(game.uuid)) { reachedKnown = true; continue; }
            if (!game.results.length) continue; // not finished
            db.insertGame(id, game);
            added++;
        }
        if (reachedKnown || !games.length || !nextIndex || nextIndex === lastIndex) break;
        lastIndex = nextIndex;
    }
    if (added) log(`Tournament ${id}: ${added} new game(s) from ${pages} page(s).`);
    db.setMeta('checkedAt:' + id, new Date().toISOString()); // shown as "last updated" for this tournament
    return added;
}

async function poll() {
    if (!client.connected) {
        await client.connect();
        contests.clear();
    }
    let added = 0, failed = 0, lastErr = null;
    for (const t of cfg.tournaments) {
        try {
            added += await pollOne(t.id);
        } catch (err) {
            // a lost connection or expired login stops the run; anything else skips this tournament
            if (err.fatal || !client.connected) throw err;
            failed++;
            lastErr = err;
            contests.delete(t.id);
            log(`Tournament ${t.id}: check failed: ${err.message}`);
        }
    }
    if (failed && failed === cfg.tournaments.length) throw lastErr;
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
        const index = writeStandings(db, cfg);
        report(index, added || first);
        if (added || first) log(`${added} new game(s) in all.`);
        first = false;
        if (publishing) await publishNow();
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
