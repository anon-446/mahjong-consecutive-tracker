'use strict';
// Shows the view named by the address: #t<id> is a tournament's leaderboard, #t<id>/about explains
// its rules and columns, #about does so with the first tournament's numbers, and anything else is the list of tournaments.
(() => {
    const box = name => document.getElementById('view-' + name);
    const scrolls = new Map(); // address -> how far down it was when left
    let name = null;
    let hash = null;

    function parse(h) {
        const m = h.match(/^#t(\d+)(\/about)?$/);
        if (m) return [m[2] ? 'about' : 'board', Number(m[1])];
        return [h === '#about' ? 'about' : 'home', null];
    }

    function go() {
        const first = name === null;
        if (!first) {
            scrolls.set(hash, scrollY);
            views[name].hide();
            box(name).hidden = true;
        }
        let id;
        hash = location.hash;
        [name, id] = parse(hash);
        box(name).hidden = false;
        views[name].show(id);
        if (first) return;
        // What a page load would do: move keyboard focus to the new view and set the scroll
        // position. The list and leaderboards reopen where they were left, About at its top.
        box(name).querySelector('h1').focus({ preventScroll: true });
        scrollTo(0, name === 'about' ? 0 : scrolls.get(hash) || 0);
    }

    // The browser would restore the scroll before the view has changed. Let it do so on a reload.
    history.scrollRestoration = 'manual';
    addEventListener('pagehide', () => { history.scrollRestoration = 'auto'; });
    addEventListener('pageshow', () => { history.scrollRestoration = 'manual'; });
    addEventListener('hashchange', go);
    go();
})();
