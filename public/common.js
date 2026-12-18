'use strict';
// Shared by the leaderboard and the About page: where the standings files are, and which
// tournament is selected (the URL's #t<id>, else the first in config.json).
window.standings = (() => {
    // On GitHub Pages (<owner>.github.io/<repo>/) the files come from the repo's `data` branch,
    // which the track workflow updates; anywhere else, from beside the page.
    function url(path) {
        const m = location.hostname.match(/^([^.]+)\.github\.io$/);
        const repo = location.pathname.split('/')[1];
        const base = m && repo ? `https://raw.githubusercontent.com/${m[1]}/${repo}/data/` : '';
        return base + path + '?t=' + Date.now();
    }

    async function getJson(path) {
        const r = await fetch(url(path), { cache: 'no-store' });
        if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
        return r.json();
    }

    // The list of tournaments. Before the tracker first wrote tournaments.json there was a
    // single data.json; read that as a list of one.
    async function index() {
        try {
            return (await getJson('tournaments.json')).tournaments;
        } catch (err) {
            if (err.status !== 404) throw err;
            const old = await getJson('data.json');
            return [{ id: old.contest.id, name: old.contest.name, streakLength: old.scoring.streakLength, legacy: old }];
        }
    }

    function selectedId(list) {
        const m = location.hash.match(/^#t(\d+)$/);
        const id = m ? Number(m[1]) : null;
        return list.some(t => t.id === id) ? id : list[0] && list[0].id;
    }

    async function load(list, id) {
        const t = list.find(x => x.id === id);
        return t.legacy || getJson(t.file);
    }

    return { index, selectedId, load };
})();
