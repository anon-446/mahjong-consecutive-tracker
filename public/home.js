'use strict';
// Front page: one card per tournament (from tournaments.json), each linking to its leaderboard.
// Names come from the game, so they are only ever set with textContent.
(() => {
    const $ = id => document.getElementById(id);
    let updatedAt = null;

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
    function showUpdated() {
        if (!updatedAt) return;
        $('updated').textContent = `Last updated ${ago(updatedAt)}`;
        $('updated').title = updatedAt.toLocaleString();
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
        const a = el('a', { href: 'tournament.html#t' + t.id },
            el('h2', { text: t.name || `Tournament ${t.id}` }),
            el('span', { class: 'muted small', text: `Tournament ${t.id}` }),
            facts);
        return el('li', {}, a);
    }

    async function load() {
        const btn = $('refresh');
        btn.disabled = true;
        btn.textContent = 'Refreshing…';
        try {
            const list = await standings.index();
            updatedAt = list[0] && list[0].updatedAt ? new Date(list[0].updatedAt) : null;
            $('list').replaceChildren(...list.map(card));
            $('empty').hidden = list.length > 0;
            $('error').hidden = true;
            showUpdated();
        } catch (err) {
            $('error').textContent = `Could not load the tournaments (${err.message}).`;
            $('error').hidden = false;
        } finally {
            btn.disabled = false;
            btn.textContent = 'Refresh';
        }
    }

    $('refresh').addEventListener('click', load);
    setInterval(showUpdated, 30000);
    load();
})();
