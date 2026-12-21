'use strict';
// Fills the About view's numbers (N, uma, return points, oka, the worked example) from the
// selected tournament's standings, so they follow its rules and config.json. Text is only set with textContent.
(() => {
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
        const src = {
            mahjongsoul: 'The starting points, return points and uma are read from the tournament\'s own settings in Mahjong Soul.',
            config: 'The scoring settings for this tournament are set by the site\'s owner.',
            default: 'The tournament\'s settings have not been read yet, so standard settings are shown.',
        }[data.rulesSource];
        const c = data.scoreCheck;
        const check = c && c.checked ? (c.mismatches
            ? ` ${c.mismatches} of ${c.checked} results differ from the game's own scores` +
              (data.scores === 'mahjongsoul' ? "; the game's scores are used." : '.')
            : ` Worked out this way, all ${c.checked.toLocaleString()} results match the game's own scores.`) : '';
        if (src) document.getElementById('source').textContent = src + check;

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

    let latest = 0; // counts openings, so a slow load can't overwrite a newer one
    views.about = {
        // With no tournament in the address, the first one's rules serve as the example.
        async show(id) {
            const turn = ++latest;
            document.title = 'About: consecutive streaks';
            const back = document.getElementById('back');
            back.href = id ? '#t' + id : '#/';
            back.textContent = id ? 'Back to the leaderboard' : 'All tournaments';
            document.getElementById('varies').hidden = true;
            aboutSound.opened();
            if (standings.cached(id)) return fill(standings.cached(id)); // coming from its leaderboard
            document.getElementById('contest').textContent = 'How the leaderboard works';
            try {
                const list = await standings.index();
                const data = await standings.load(list, id || list[0].id);
                if (turn !== latest) return;
                document.getElementById('varies').hidden = !!id || list.length < 2;
                fill(data);
            } catch {
                if (turn !== latest) return;
                document.getElementById('contest').textContent =
                    'Could not load the tournament\'s rules, so the numbers below are only an example.';
            }
        },
        hide() {
            latest++;
            aboutSound.closed();
        },
    };
})();
