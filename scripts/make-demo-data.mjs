// Writes made-up standings to public/ so the page can be tried without a login:
//   node scripts/make-demo-data.mjs
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { openDb } from '../src/db.mjs';
import { writeStandings } from '../src/output.mjs';
import { normalizeTournaments } from '../src/config.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const db = openDb(join(mkdtempSync(join(tmpdir(), 'demo-')), 'demo.sqlite'));
const names = ['Akagi', 'Saki', 'Nodoka', 'Koromo', 'Teru', 'Hisa', 'Mako', 'Yuuki', 'Toyone', 'Kuro', 'Yuu', 'Awai'];
let seed = 7;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 60; i++) {
    const seats = [...names.keys()].sort(() => rnd() - 0.5).slice(0, 4);
    let left = 100000;
    const pts = [0, 1, 2].map(() => { const p = Math.round((10000 + rnd() * 30000) / 100) * 100; left -= p; return p; });
    pts.push(left);
    db.insertGame(1, { uuid: 'demo-' + i, startTime: 1765000000 + i * 3000, endTime: 1765002000 + i * 3000,
        results: seats.map((a, seat) => ({ seat, accountId: a + 1, nickname: names[a], points: pts[seat] })) });
}
db.setMeta('contestName:1', 'Demo tournament');
db.setMeta('rules:1', JSON.stringify({ players: 4, uma: [15, 5, -5, -15], startingPoints: 25000, returnPoints: 25000,
    rankRule: 15, streakLength: 5, game: { length: 'South', targetPoints: 30000, bust: false, redFives: 3, openTanyao: true,
        minHan: 1, headBump: false, tripleRonAborts: false, thinkingTime: [5, 20] } }));
const [t] = writeStandings(db, { tournaments: normalizeTournaments({ tournaments: [1] }), outDir: join(root, 'public') });
console.error(`Wrote demo data: ${t.gameCount} games, ${t.players} players.`);
