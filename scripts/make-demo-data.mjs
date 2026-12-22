// Writes made-up standings to public/ so the page can be tried without a login:
//   node scripts/make-demo-data.mjs
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { openDb } from '../src/db.mjs';
import { writeStandings } from '../src/output.mjs';
import { normalizeTournaments } from '../src/config.mjs';
import { rulesFromDetail, gameRulesFromDetail } from '../src/mjsoul.mjs';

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
const detail = { rank_rule: 15, game_mode: { mode: 2, detail_rule: { init_point: 25000, jingsuanyuandian: 25000, fandian: 30000,
    shunweima_2: 5, shunweima_3: -5, shunweima_4: -15, dora_count: 3, shiduan: 1, fanfu: 1, time_fixed: 5, time_add: 20,
    have_nanruxiru: true, have_qieshangmanguan: true, have_yifa: true, have_li_dora: true, have_liujumanguan: true,
    have_sifenglianda: true, have_sigangsanle: true, have_sijializhi: true, have_jiuzhongjiupai: true,
    have_helelianzhuang: true, have_tingpailianzhuang: true, have_helezhongju: true, have_tingpaizhongju: true } } };
db.setMeta('rules:1', JSON.stringify({ ...rulesFromDetail(detail), game: gameRulesFromDetail(detail) }));
const [t] = writeStandings(db, { tournaments: normalizeTournaments({ tournaments: [1] }), outDir: join(root, 'public') });
console.error(`Wrote demo data: ${t.gameCount} games, ${t.players} players.`);
