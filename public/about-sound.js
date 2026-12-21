'use strict';
// Plays about.mp3 when the About page opens, at most once a week per browser. Loaded by the
// leaderboard, where a click on its About button starts the sound, and by the About page, for
// visitors who get there another way.
(() => {
    const KEY = 'aboutSoundPlayedAt';
    const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
    const MAX_WAIT_MS = 1500; // the sound lasts 0.9 s; never hold the visitor much longer
    const EVENTS = ['click', 'keydown'];

    function due() {
        const age = Date.now() - Number(localStorage.getItem(KEY));
        return age >= WEEK_MS || age < 0; // negative: the clock was once set ahead
    }

    let audio;
    function load() {
        audio ||= new Audio('about.mp3');
        audio.preload = 'auto';
    }

    async function play() {
        if (!due()) return; // another tab may have played it meanwhile
        load();
        await audio.play();
        localStorage.setItem(KEY, String(Date.now())); // only once it has really started
    }

    function stopWaiting() {
        EVENTS.forEach(e => removeEventListener(e, onInput));
    }

    function onInput(event) {
        if (event.target.closest?.('a')) return; // leaving the page would cut it off
        play().then(stopWaiting, () => { /* still blocked: try the next click or key */ });
    }

    try {
        if (!due()) return;
    } catch { return; } // no storage, so no way to keep to once a week

    // Browsers only allow sound in answer to a click, and some forget the click once the next page
    // opens. So the About button plays it here and opens the page when it ends.
    const button = document.getElementById('about');
    if (button) {
        load(); // ahead of the click, so it starts at once
        button.addEventListener('click', event => {
            // a new tab or window leaves this page open: the About page there handles it
            if (event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || !due()) return;
            event.preventDefault();
            let left = false;
            const leave = () => {
                if (!left) location.href = button.href;
                left = true;
            };
            audio.addEventListener('ended', leave, { once: true });
            setTimeout(leave, MAX_WAIT_MS);
            play().catch(leave);
        });
        return;
    }

    // On the About page: play it now if the browser lets us, else on the first click or key press.
    play().catch(() => EVENTS.forEach(e => addEventListener(e, onInput)));
})();
