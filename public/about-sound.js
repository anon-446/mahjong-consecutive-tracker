'use strict';
// Plays about.mp3 when the About view opens, at most once a week per browser. Browsers only allow
// sound in answer to a click or key press, so a click on the About button starts it. Visitors who
// open an About link directly hear it on their first click or key press there.
window.aboutSound = (() => {
    const KEY = 'aboutSoundPlayedAt';
    const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
    const EVENTS = ['click', 'keydown'];

    function due() {
        try {
            const age = Date.now() - Number(localStorage.getItem(KEY));
            return age >= WEEK_MS || age < 0; // negative: the clock was once set ahead
        } catch { return false; } // no storage, so no way to keep to once a week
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

    function closed() {
        EVENTS.forEach(e => removeEventListener(e, onInput));
    }

    function onInput() {
        play().then(closed, () => { /* still blocked: try the next click or key */ });
    }

    let isOpen = false;
    function opened() {
        isOpen = true;
        play().catch(() => { if (isOpen) EVENTS.forEach(e => addEventListener(e, onInput)); });
    }

    if (due()) load(); // ahead of the click, so it starts at once
    document.getElementById('about-link').addEventListener('click', event => {
        // a new tab or window: the About view there handles it
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        play().catch(() => { /* blocked: the About view tries again */ });
    });

    return { opened, closed() { isOpen = false; closed(); } };
})();
