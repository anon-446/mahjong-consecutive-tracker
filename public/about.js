'use strict';
// Fills the About view's numbers (N and N-1) from the selected tournament's standings.
// Text is only set with textContent.
(() => {
    const all = sel => document.querySelectorAll(sel);
    const set = (sel, text) => all(sel).forEach(e => { e.textContent = text; });

    function fill(data) {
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
