'use strict';
// Shared by the leaderboard and the About page: where the standings files are, and which
// tournament is selected (the address's #t<id>, else the first in config.json).
window.standings = (() => {
    // The standings sit beside the page: the track workflow deploys them with the site.
    function url(path) {
        return path + '?t=' + Date.now();
    }

    async function getJson(path) {
        const r = await fetch(url(path), { cache: 'no-store' });
        if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
        return r.json();
    }

    // The list of tournaments, in config order.
    async function index() {
        return (await getJson('tournaments.json')).tournaments;
    }

    // The tournament in the address (#t<id>); with none, the first. Null if it isn't listed.
    function selectedId(list) {
        const m = location.hash.match(/^#t(\d+)$/);
        const id = m ? Number(m[1]) : list[0] && list[0].id;
        return list.some(t => t.id === id) ? id : null;
    }

    async function load(list, id) {
        return getJson(list.find(x => x.id === id).file);
    }

    return { index, selectedId, load };
})();
