'use strict';
// Plays about.mp3 when the About page opens, at most once a week per browser.
(() => {
    const KEY = 'aboutSoundPlayedAt';
    const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
    const EVENTS = ['click', 'keydown'];

    function due() {
        const age = Date.now() - Number(localStorage.getItem(KEY));
        return age >= WEEK_MS || age < 0; // negative: the clock was once set ahead
    }

    let audio;
    async function play() {
        if (!due()) return; // another tab may have played it meanwhile
        audio ||= new Audio('about.mp3');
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
    // Browsers block sound until the visitor has clicked something on the site. If that
    // happens here, the first click or key press on the page plays it instead.
    play().catch(() => EVENTS.forEach(e => addEventListener(e, onInput)));
})();
