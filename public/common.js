'use strict';
// Shared by the views: where the standings files are, and the last copy loaded of each.
// Each view registers itself in window.views as { show(id), hide() }; router.js calls them.
window.views = {};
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

    const loaded = new Map(); // tournament id -> its standings, as last loaded

    async function load(list, id) {
        const data = await getJson(list.find(x => x.id === id).file);
        loaded.set(id, data);
        return data;
    }

    return { index, load, cached: id => loaded.get(id) };
})();
