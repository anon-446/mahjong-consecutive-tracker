'use strict';
// Front page: one card per tournament (from tournaments.json), each linking to its leaderboard.
// Names come from the game, so they are only ever set with textContent.
(() => {
    const $ = id => document.getElementById(id);
    const RELOAD_MS = 120000; // the list reloads itself; each tournament is checked about every 5 minutes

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

    const signed = n => (n > 0 ? '+' : '') + n.toFixed(1);
    function ago(date) {
        const s = Math.round((Date.now() - date) / 1000);
        if (s < 60) return 'just now';
        if (s < 3600) return `${Math.floor(s / 60)} min ago`;
        if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
        return `${Math.floor(s / 86400)} d ago`;
    }
    // "Checked 3 min ago" for each card, from that tournament's own last successful check
    function showChecked() {
        for (const e of document.querySelectorAll('[data-checked]')) {
            const d = new Date(e.dataset.checked);
            e.textContent = `Checked ${ago(d)}`;
            e.title = d.toLocaleString();
        }
    }

    function card(t) {
        const facts = el('dl', { class: 'facts' });
        const add = (k, v) => facts.append(el('dt', { text: k }), el('dd', { text: v }));
        add('Streak', `Best ${t.streakLength} in a row`);
        if (t.uma) {
            const oka = (t.returnPoints - t.startingPoints) * t.uma.length / 1000;
            add('Rules', `uma ${t.uma.join(' / ')} · start ${t.startingPoints.toLocaleString()}` + (oka ? ` · oka ${oka}` : ''));
        }
        add('Games', `${t.gameCount.toLocaleString()} games · ${t.players} players`);
        if (t.leader) add('Leader', `${t.leader.nickname}, ${signed(t.leader.best)}`);
        if (t.lastGameAt) add('Last game', new Date(t.lastGameAt * 1000).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }));
        const checked = t.updatedAt ? el('span', { class: 'checked', 'data-checked': t.updatedAt })
            : el('span', { class: 'checked', text: 'Not checked yet' });
        const a = el('a', { href: '#t' + t.id },
            el('h2', { text: t.name || `Tournament ${t.id}` }),
            el('p', { class: 'muted small meta' }, el('span', { text: `Tournament ${t.id}` }), checked),
            facts);
        return el('li', {}, a);
    }

    async function load() {
        try {
            const list = await standings.index();
            $('list').replaceChildren(...list.map(card));
            $('empty').hidden = list.length > 0;
            $('home-error').hidden = true;
            showChecked();
        } catch (err) {
            $('home-error').textContent = `Could not load the tournaments (${err.message}).`;
            $('home-error').hidden = false;
        }
    }

    let timers = [];
    views.home = {
        show() {
            document.title = 'Mahjong Soul streak tracker';
            timers = [setInterval(showChecked, 30000), setInterval(load, RELOAD_MS)];
            load();
        },
        hide() { timers.forEach(clearInterval); },
    };
})();
