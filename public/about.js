'use strict';
// Fills the About view's numbers (N and N-1) and its rules section from the selected tournament's standings.
// Text is only set with textContent.
(() => {
    const all = sel => document.querySelectorAll(sel);
    const set = (sel, text) => all(sel).forEach(e => { e.textContent = text; });

    const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);

    // [name, value] for each rule worth showing; scoring comes from data.scoring, which
    // includes any overrides in config.json.
    function ruleRows(s, r) {
        const oka = (s.returnPoints - s.startingPoints) * s.uma.length / 1000;
        const rows = [];
        const { kind, games } = r.ranking;
        const ranking = { series: `Best total over ${games} games in a row`, recent: `Total of the last ${games} games`,
            team: 'Team total' }[kind];
        if (ranking) rows.push(['Ranking', ranking]);
        rows.push(['Game', `${r.players}-player${r.length ? ', ' + r.length : ''}`]);
        rows.push(['Starting points', s.startingPoints.toLocaleString()]);
        rows.push(['Return points', s.returnPoints.toLocaleString()]);
        if (r.targetPoints) rows.push(['Points to win', `${r.targetPoints.toLocaleString()} for 1st, or the game goes on`]);
        rows.push(['Uma', s.uma.map(signed).join(' / ')]);
        rows.push(['Oka', oka ? `${signed(oka)} for 1st` : 'None']);
        rows.push(['Bust', r.bust ? 'The game ends if a player drops below 0' : 'Off, play continues below 0']);
        rows.push(['Red fives', r.redFives ? String(r.redFives) : 'None']);
        rows.push(['Open tanyao', r.openTanyao ? 'Yes' : 'No']);
        rows.push(['Minimum han', String(r.minHan)]);
        rows.push(['Multiple ron', r.headBump ? 'No, head bump' : r.tripleRonAborts ? 'Double ron; triple ron is a draw' : 'Yes']);
        const [turn, extra] = r.thinkingTime;
        if (turn || extra) rows.push(['Thinking time', `${turn} + ${extra} seconds`]);
        return rows;
    }

    function fillRules(data) {
        document.getElementById('rules-section').hidden = !data.rules;
        if (!data.rules) return;
        document.getElementById('rules-list').replaceChildren(...ruleRows(data.scoring, data.rules).flatMap(row =>
            row.map((text, i) => Object.assign(document.createElement(i ? 'dd' : 'dt'), { textContent: text }))));
    }

    function fill(data) {
        fillRules(data);
        const s = data.scoring;
        set('.n', String(s.streakLength));
        set('.n1', String(s.streakLength - 1));
        const name = data.contest.name || `Tournament ${data.contest.id}`;
        document.getElementById('contest').textContent = `${name} (tournament ${data.contest.id})`;
    }

    let latest = 0; // counts openings, so a slow load can't overwrite a newer one
    views.about = {
        // With no tournament in the address, the first one's N serves as the example.
        async show(id) {
            const turn = ++latest;
            document.title = 'About: consecutive streaks';
            const back = document.getElementById('back');
            back.href = id ? '#t' + id : '#/';
            back.textContent = id ? 'Back to the leaderboard' : 'All tournaments';
            document.getElementById('varies').hidden = true;
            document.getElementById('rules-section').hidden = true; // until this tournament's are in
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
                    'Could not load the tournament\'s settings, so the numbers below are only an example.';
            }
        },
        hide() {
            latest++;
            aboutSound.closed();
        },
    };
})();
