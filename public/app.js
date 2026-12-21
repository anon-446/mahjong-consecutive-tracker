'use strict';
// Reads the standings (written by the tracker; see common.js) and draws the leaderboard. Player names come from
// the game, so they are only ever set with textContent.
(() => {
    const $ = id => document.getElementById(id);
    const tbody = document.querySelector('#board tbody');
    let data = null;
    const open = new Set(); // account ids whose details are shown
    const PIN_KEY = 'pinnedPlayers';
    let pinned = new Set();
    try { pinned = new Set(JSON.parse(localStorage.getItem(PIN_KEY) || '[]')); } catch { /* no storage */ }
    function togglePin(id) {
        pinned.has(id) ? pinned.delete(id) : pinned.add(id);
        try { localStorage.setItem(PIN_KEY, JSON.stringify([...pinned])); } catch { /* no storage */ }
        render();
    }

    let currentId = null;
    let visible = false;
    let latest = 0;      // counts loads, so a slow one can't overwrite a newer one

    function showTitle() {
        if (!visible) return; // a load can finish after the visitor has moved to another view
        document.title = data ? `${data.contest.name || `Tournament ${data.contest.id}`}: consecutive ${data.scoring.streakLength}`
            : 'Consecutive streaks';
    }

    // Forget the last tournament, so none of it shows while the next one loads.
    function clear(title) {
        data = null;
        open.clear();
        tbody.replaceChildren();
        $('title').textContent = title;
        for (const id of ['rules', 'count', 'updated']) $(id).textContent = '';
        $('updated').title = '';
        $('error').hidden = true;
        showTitle();
    }

    const fmt = n => (n > 0 ? '+' : '') + n.toFixed(1);
    const signClass = n => (n > 0 ? 'pos' : n < 0 ? 'neg' : '');
    const ordinal = r => r + (['st', 'nd', 'rd'][r - 1] || 'th');

    function el(tag, attrs = {}, ...children) {
        const e = document.createElement(tag);
        for (const [k, v] of Object.entries(attrs)) {
            if (k === 'text') e.textContent = v;
            else if (k === 'class') e.className = v;
            else e.setAttribute(k, v);
        }
        for (const c of children) if (c) e.append(c);
        return e;
    }

    function scoreCell(n, extra = '') {
        if (n == null) return el('td', { class: 'num muted ' + extra, text: '–' });
        return el('td', { class: `num ${signClass(n)} ${extra}`, text: fmt(n) });
    }

    function ago(date) {
        const s = Math.round((Date.now() - date) / 1000);
        if (s < 60) return 'just now';
        if (s < 3600) return `${Math.floor(s / 60)} min ago`;
        if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
        return `${Math.floor(s / 86400)} d ago`;
    }

    function showUpdated() {
        if (!data) return;
        if (!data.updatedAt) { $('updated').textContent = 'Not checked yet'; return; }
        const d = new Date(data.updatedAt);
        $('updated').textContent = `Last updated ${ago(d)}`;
        $('updated').title = d.toLocaleString();
    }

    function gamesTable(title, total, games) {
        const box = el('div');
        box.append(el('h3', { text: `${title}: ${games.length ? fmt(total) : 'none yet'}` }));
        if (!games.length) return box;
        const t = el('table');
        t.append(el('tr', {}, el('th', { text: 'Finished' }), el('th', { text: 'Place' }),
            el('th', { class: 'num', text: 'Points' }), el('th', { class: 'num', text: 'Score' })));
        for (const g of games) {
            t.append(el('tr', {},
                el('td', { text: new Date(g.endTime * 1000).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' }) }),
                el('td', { text: ordinal(g.rank) }),
                el('td', { class: 'num', text: g.points.toLocaleString() }),
                scoreCell(g.score)));
        }
        box.append(t);
        return box;
    }

    // Each of the last N-1 game scores, oldest first.
    function scoresCell(games) {
        const td = el('td', { class: 'scores' });
        if (!games.length) td.append(el('span', { class: 'muted', text: '–' }));
        for (const g of games) td.append(el('span', { class: 'chip ' + signClass(g.score), text: fmt(g.score), title: ordinal(g.rank) + ', ' + g.points.toLocaleString() }));
        return td;
    }

    function pinCell(p) {
        const on = pinned.has(p.accountId);
        const b = el('button', { type: 'button', class: 'pinbtn' + (on ? ' on' : ''), 'aria-pressed': String(on),
            'aria-label': (on ? 'Unpin ' : 'Pin ') + p.nickname, title: on ? 'Unpin' : 'Pin to top', text: on ? '★' : '☆' });
        b.addEventListener('click', e => { e.stopPropagation(); togglePin(p.accountId); });
        return el('td', { class: 'pin' }, b);
    }

    function render() {
        if (!data) return;
        const n = data.scoring.streakLength;
        const q = $('filter').value.trim().toLowerCase();
        tbody.replaceChildren();
        let shown = 0;
        const ranked = data.players.map((p, i) => ({ p, rank: p.best ? i + 1 : null }));
        // Pinned players stay on top whatever the filter; the rest follow, filtered.
        const top = ranked.filter(x => pinned.has(x.p.accountId));
        const rest = ranked.filter(x => !pinned.has(x.p.accountId) && (!q || x.p.nickname.toLowerCase().includes(q)));
        [...top, ...rest].forEach(({ p, rank }, k) => {
            shown++;
            const cls = 'player' + (open.has(p.accountId) ? ' open' : '') + (pinned.has(p.accountId) ? ' pinned' : '') +
                (top.length && k === top.length - 1 && rest.length ? ' last-pinned' : '');
            const row = el('tr', { class: cls },
                pinCell(p),
                el('td', { class: 'num muted', text: rank ? String(rank) : '' }),
                el('td', { text: p.nickname }),
                scoreCell(p.best && p.best.total),
                scoreCell(p.current.games.length ? p.current.total : null),
                scoresCell(p.current.games),
                scoreCell(p.neededToBeatBest),
                el('td', { class: 'num', text: String(p.gamesPlayed) }));
            row.addEventListener('click', () => {
                open.has(p.accountId) ? open.delete(p.accountId) : open.add(p.accountId);
                render();
            });
            tbody.append(row);
            if (open.has(p.accountId)) {
                const td = el('td', { colspan: '8' });
                td.append(el('div', { class: 'windows' },
                    gamesTable(`Last ${n - 1} games`, p.current.total, p.current.games),
                    gamesTable(`Best ${n} in a row`, p.best ? p.best.total : 0, p.best ? p.best.games : [])));
                tbody.append(el('tr', { class: 'detail' }, td));
            }
        });
        $('count').textContent = `${shown} of ${data.players.length} players · ${data.gameCount} games` + (top.length ? ` · ${top.length} pinned` : '');
    }

    async function load() {
        const turn = ++latest;
        const btn = $('refresh');
        btn.disabled = true;
        btn.textContent = 'Refreshing…';
        try {
            const list = await standings.index();
            if (turn !== latest) return;
            if (!list.some(t => t.id === currentId)) {
                clear('Tournament not found');
                const msg = $('error');
                msg.replaceChildren('This tournament isn\'t tracked here. ',
                    el('a', { href: '#/', text: 'See all tournaments' }), '.');
                msg.hidden = false;
                return;
            }
            const loaded = await standings.load(list, currentId);
            if (turn !== latest) return;
            data = loaded;
            const s = data.scoring;
            const name = data.contest.name || `Tournament ${data.contest.id}`;
            showTitle();
            $('title').textContent = name;
            const oka = (s.returnPoints - s.startingPoints) * s.uma.length / 1000;
            $('rules').textContent = `Best ${s.streakLength} games in a row · uma ${s.uma.join(' / ')}` +
                (oka ? ` · oka ${oka}` : '') + ` · start ${s.startingPoints.toLocaleString()}`;
            $('h-best').textContent = `Best ${s.streakLength}`;
            $('h-current').textContent = `Last ${s.streakLength - 1}`;
            $('h-scores').textContent = `Last ${s.streakLength - 1} scores`;
            $('error').hidden = true;
            showUpdated();
            render();
        } catch (err) {
            if (turn !== latest) return;
            $('error').textContent = `Could not load the standings (${err.message}).`;
            $('error').hidden = false;
        } finally {
            if (turn === latest) {
                btn.disabled = false;
                btn.textContent = 'Refresh';
            }
        }
    }

    $('refresh').addEventListener('click', load);
    $('filter').addEventListener('input', render);
    let timer;
    views.board = {
        // Coming back to the same tournament keeps the filter and the open rows.
        show(id) {
            visible = true;
            if (id !== currentId) {
                currentId = id;
                $('filter').value = '';
                clear('Consecutive streaks');
                $('updated').textContent = 'Loading…';
                $('about-link').href = `#t${id}/about`;
            }
            showTitle();
            showUpdated();
            timer = setInterval(showUpdated, 30000);
            load();
        },
        hide() {
            visible = false;
            clearInterval(timer);
        },
    };
})();
