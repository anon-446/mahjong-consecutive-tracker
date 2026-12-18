'use strict';
// Fills the About page's numbers (N, uma, return points, oka, the worked example) from
// data.json, so it stays right when config.json changes. Text is only set with textContent.
(() => {
    // Same source as app.js: the `data` branch on GitHub Pages, data.json beside the page elsewhere.
    function dataUrl() {
        const m = location.hostname.match(/^([^.]+)\.github\.io$/);
        const repo = location.pathname.split('/')[1];
        if (m && repo) return `https://raw.githubusercontent.com/${m[1]}/${repo}/data/data.json`;
        return 'data.json';
    }
    const all = sel => document.querySelectorAll(sel);
    const set = (sel, text) => all(sel).forEach(e => { e.textContent = text; });
    const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n).toFixed(1);
    const plusMinus = n => (n < 0 ? ' − ' : ' + ') + Math.abs(n);
    const ordinal = r => r + (['st', 'nd', 'rd'][r - 1] || 'th');

    function fill(data) {
        const s = data.scoring;
        const players = s.uma.length;
        const oka = (s.returnPoints - s.startingPoints) * players / 1000;
        set('.n', String(s.streakLength));
        set('.n1', String(s.streakLength - 1));
        set('.ret', s.returnPoints.toLocaleString());
        set('.uma', s.uma.map(u => (u > 0 ? '+' : u < 0 ? '−' : '') + Math.abs(u)).join(' / '));
        set('.oka', oka ? ` 1st also gets an oka of +${oka}.` : ' There is no oka.');
        const name = data.contest.name || `Tournament ${data.contest.id}`;
        document.getElementById('contest').textContent = `${name} (tournament ${data.contest.id})`;

        // Worked example: a spread of final points that sums to the starting total.
        const start = s.startingPoints * players;
        const shape = [1.68, 1.12, 0.84, 0.36].slice(0, players);
        const pts = shape.map(f => Math.round((f * start / players) / 100) * 100);
        pts[players - 1] += start - pts.reduce((a, b) => a + b, 0);
        const table = document.querySelector('table.example');
        table.querySelectorAll('tr:not(:first-child)').forEach(r => r.remove());
        pts.forEach((p, i) => {
            const raw = (p - s.returnPoints) / 1000;
            const bonus = s.uma[i] + (i === 0 ? oka : 0);
            const score = Math.round((raw + bonus) * 10) / 10;
            const tr = document.createElement('tr');
            for (const [text, cls] of [[ordinal(i + 1), ''], [p.toLocaleString(), 'num'],
                [signed(raw) + plusMinus(bonus), 'num'], [signed(score), 'num ' + (score > 0 ? 'pos' : score < 0 ? 'neg' : '')]]) {
                const td = document.createElement('td');
                td.className = cls;
                td.textContent = text;
                tr.append(td);
            }
            table.append(tr);
        });
    }

    fetch(dataUrl() + '?t=' + Date.now(), { cache: 'no-store' })
        .then(r => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
        .then(fill)
        .catch(() => { /* keep the default numbers written in the page */ });
})();
