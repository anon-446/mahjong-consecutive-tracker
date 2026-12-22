'use strict';
// Fills the About view's numbers (N and N-1) and its rules section from the selected tournament's standings.
// Text is only set with textContent.
(() => {
    const all = sel => document.querySelectorAll(sel);
    const set = (sel, text) => all(sel).forEach(e => { e.textContent = text; });

    const signed = n => (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n);

    const yesNo = on => on ? 'Yes' : 'No';
    const onAny = list => list.length ? 'On a ' + list.join(' or ') : 'No';

    const capital = text => text.replace(/^./, c => c.toUpperCase());

    // Modes with rules of their own, summed up from the game's description of them.
    const SPECIAL_RULES = {
        'Limitless Asura': [
            ['Wild tile', 'Everyone is dealt one. It stands for any tile except a red five, and can\'t be discarded or used in a call'],
            ['Tile exchange', 'Each player swaps 3 tiles with another player after the deal'],
            ['Hand ends', 'After 3 players have won, or at an exhaustive draw'],
            ['Dealer repeats', 'Never, and there is no honba'],
            ['Noten payment', '1,000 to each tenpai player from each noten player'],
            ['Pao', 'Off'],
        ],
    };

    // [heading, [[name, value], ...]] for the rules worth showing; scoring comes from
    // data.scoring, which includes any overrides in config.json.
    function ruleGroups(s, r) {
        const oka = (s.returnPoints - s.startingPoints) * s.uma.length / 1000;
        const { kind, games } = r.ranking;
        const ranking = { series: `Best total over ${games} games in a row`, recent: `Total of the last ${games} games`,
            team: 'Team total' }[kind];
        const target = r.targetPoints.toLocaleString();
        const [turn, extra] = r.thinkingTime;
        const h = r.hands, d = r.draws; // missing from standings written before these were read
        const special = r.specialMode && !h; // its own rules replace the usual ones
        const groups = [
            ['Format', [
                ranking && ['Ranking', ranking],
                r.specialMode && ['Mode', r.specialMode],
                ['Game', `${r.players}-player${r.length ? ', ' + r.length : ''}`],
                ['Starting points', s.startingPoints.toLocaleString()],
                ['Return points', s.returnPoints.toLocaleString()],
                r.targetPoints && r.extraRound !== false && !special && ['Points to win', `${target} for 1st, or the game goes on`],
                ['Uma', s.uma.map(signed).join(' / ')],
                ['Oka', oka ? `${signed(oka)} for 1st` : 'None'],
                ['Bust', r.bust ? 'The game ends if a player drops below 0' : 'Off, play continues below 0'],
                (turn || extra) && ['Thinking time', `${turn} + ${extra} seconds`],
            ]],
        ];
        if (special) {
            if (SPECIAL_RULES[r.specialMode]) groups.push([`${r.specialMode} rules`, SPECIAL_RULES[r.specialMode]]);
            return groups.map(([title, rows]) => [title, rows.filter(Boolean)]);
        }
        groups.push(['Hands', [
            ['Red fives', r.redFives ? String(r.redFives) : 'None'],
            ['Open tanyao', yesNo(r.openTanyao)],
            ['Minimum han', String(r.minHan)],
            ['Multiple ron', r.headBump ? 'No, head bump' : r.tripleRonAborts ? 'Double ron; triple ron is a draw' : 'Yes'],
            ...(h ? [
                ['Kiriage mangan', yesNo(h.kiriage)],
                'doubleYakuman' in h && ['Double yakuman', yesNo(h.doubleYakuman)],
                ['Combined yakuman', yesNo(h.combinedYakuman)],
                ['Counted yakuman', yesNo(h.countedYakuman)],
                h.renhou && ['Renhou', capital(String(h.renhou))],
                h.localYaku && ['Local yaku', 'Yes'],
                h.pao && ['Pao', capital(h.pao)],
                ['Ippatsu', yesNo(h.ippatsu)],
                ['Ura dora', yesNo(h.uraDora)],
                ['Open kan dora', h.openKanDoraAtOnce ? 'Shown right away' : 'Shown after the discard'],
                'swapCalling' in h && ['Swap calling', yesNo(h.swapCalling)],
                'riichiWithoutDraw' in h && ['Riichi with no draw left', yesNo(h.riichiWithoutDraw)],
                h.doubleWindFu && ['Double wind pair', `${h.doubleWindFu} fu`],
                'kokushiRobsClosedKan' in h && ['Kokushi robs closed kan', yesNo(h.kokushiRobsClosedKan)],
            ] : []),
        ]]);
        if (d) groups.push(['Draws and dealer', [
            ['Nagashi mangan', yesNo(d.nagashiMangan)],
            ['Abortive draws', capital(d.abortive.join(', ')) || 'None'],
            ['Dealer repeats', onAny(d.dealerRepeats)],
            ['Dealer can end game', d.dealerEnds.length ? `When 1st in the last hand, on a ${d.dealerEnds.join(' or ')}` : 'No'],
        ]]);
        return groups.map(([title, rows]) => [title, rows.filter(Boolean)]);
    }

    function fillRules(data) {
        document.getElementById('rules-section').hidden = !data.rules;
        if (!data.rules) return;
        const make = (tag, text) => Object.assign(document.createElement(tag), { textContent: text });
        document.getElementById('rules-list').replaceChildren(...ruleGroups(data.scoring, data.rules).flatMap(([title, rows]) => {
            const dl = make('dl', '');
            dl.append(...rows.flatMap(([name, value]) => [make('dt', name), make('dd', value)]));
            return [make('h3', title), dl];
        }));
    }

    function fill(data) {
        fillRules(data);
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
            document.getElementById('rules-section').hidden = true; // until this tournament's are in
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
