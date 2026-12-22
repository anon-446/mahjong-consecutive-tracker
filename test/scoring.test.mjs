import { test } from 'node:test';
import assert from 'node:assert/strict';
import { placements, gameScore, buildStandings } from '../src/scoring.mjs';
import { DEFAULT_SCORING } from '../src/config.mjs';

const S = DEFAULT_SCORING;

test('placements break ties by seat', () => {
    const r = placements([{ seat: 0, points: 25000 }, { seat: 1, points: 30000 }, { seat: 2, points: 25000 }, { seat: 3, points: 20000 }]);
    assert.deepEqual(r.map(x => x.rank), [2, 1, 3, 4]);
});

test('score with 15/5 uma and no oka', () => {
    assert.equal(gameScore(42300, 1, S), 32.3);
    assert.equal(gameScore(27100, 2, S), 7.1);
    assert.equal(gameScore(18000, 3, S), -12);
    assert.equal(gameScore(12600, 4, S), -27.4);
});

test('oka goes to first', () => {
    const M = { ...S, uma: [30, 10, -10, -30], returnPoints: 30000 };
    assert.equal(gameScore(40000, 1, M), 60);   // +10 + 30 + 20 oka
    assert.equal(gameScore(30000, 2, M), 10);
});

// 4 players, each game shifts who wins, so totals are easy to check by hand.
function game(i, pts) {
    return { uuid: 'g' + i, endTime: 1000 + i, results: pts.map((p, seat) => ({ seat, accountId: seat + 1, nickname: 'P' + (seat + 1), points: p })) };
}

test('best window and current last N-1', () => {
    const scoring = { ...S, streakLength: 3 };
    const games = [
        game(1, [40000, 30000, 20000, 10000]), // P1 +30
        game(2, [40000, 30000, 20000, 10000]), // P1 +30
        game(3, [10000, 20000, 30000, 40000]), // P1 -30
        game(4, [40000, 30000, 20000, 10000]), // P1 +30
    ];
    const players = buildStandings(games.reverse(), scoring); // input order must not matter
    const p1 = players.find(p => p.accountId === 1);
    assert.equal(p1.gamesPlayed, 4);
    assert.equal(p1.best.total, 30);
    assert.deepEqual(p1.best.games.map(g => g.uuid), ['g1', 'g2', 'g3']);
    assert.deepEqual(p1.current.games.map(g => g.uuid), ['g3', 'g4']);
    assert.equal(p1.current.total, 0);
    assert.equal(p1.neededToBeatBest, 30);
});

test('players with fewer than N games have no best yet', () => {
    const players = buildStandings([game(1, [40000, 30000, 20000, 10000])], S);
    assert.equal(players.length, 4);
    assert.equal(players[0].best, null);
    assert.equal(players[0].current.games.length, 1);
    assert.equal(players[0].neededToBeatBest, null);
});

test('AI seats are skipped', () => {
    const g = game(1, [40000, 30000, 20000, 10000]);
    g.results[3].accountId = 0;
    assert.equal(buildStandings([g], S).length, 3);
});

test('rules come from the tournament settings', async () => {
    const { rulesFromDetail } = await import('../src/mjsoul.mjs');
    // as tournament 635535 sends them (fandian is not part of the score)
    const four = { game_mode: { mode: 2, detail_rule: { init_point: 25000, fandian: 30000, jingsuanyuandian: 25000,
        shunweima_2: 5, shunweima_3: -5, shunweima_4: -15 } } };
    assert.deepEqual(rulesFromDetail(four), { players: 4, uma: [15, 5, -5, -15], startingPoints: 25000, returnPoints: 25000 });
    const ranked = { game_mode: { mode: 2, detail_rule: { init_point: 25000, jingsuanyuandian: 30000,
        shunweima_2: 10, shunweima_3: -10, shunweima_4: -30 } } };
    const r = rulesFromDetail(ranked);
    assert.deepEqual(r.uma, [30, 10, -10, -30]);
    assert.equal(gameScore(40000, 1, r), 60); // +10 + 30 + 20 oka
    const three = { game_mode: { mode: 12, detail_rule: { init_point: 35000, jingsuanyuandian: 40000, shunweima_2: 0, shunweima_3: -15 } } };
    assert.deepEqual(rulesFromDetail(three), { players: 3, uma: [15, 0, -15], startingPoints: 35000, returnPoints: 40000 });
    assert.equal(rulesFromDetail({}), null);
});

test('the ranking rule gives N for best N games in a row', async () => {
    const { rulesFromDetail, rankRuleInfo } = await import('../src/mjsoul.mjs');
    assert.deepEqual(rankRuleInfo(13), { kind: 'series', games: 3 });
    assert.deepEqual(rankRuleInfo(15), { kind: 'series', games: 5 });
    assert.deepEqual(rankRuleInfo(208), { kind: 'series', games: 8 });
    assert.deepEqual(rankRuleInfo(2), { kind: 'recent', games: 5 });
    assert.deepEqual(rankRuleInfo(107), { kind: 'recent', games: 7 });
    assert.deepEqual(rankRuleInfo(0), { kind: 'none', games: 0 });
    const mode = { mode: 2, detail_rule: { init_point: 25000, jingsuanyuandian: 25000, shunweima_2: 5, shunweima_3: -5, shunweima_4: -15 } };
    const series = rulesFromDetail({ rank_rule: 13, game_mode: mode });
    assert.equal(series.rankRule, 13);
    assert.equal(series.streakLength, 3);
    // last N games is not N in a row: N stays with config.json
    const recent = rulesFromDetail({ rank_rule: 2, game_mode: mode });
    assert.equal(recent.rankRule, 2);
    assert.equal(recent.streakLength, undefined);
});

test('scoreCheck counts results that differ from the server', async () => {
    const { scoreCheck } = await import('../src/scoring.mjs');
    const g = game(1, [40000, 30000, 20000, 10000]);
    g.results.forEach((r, i) => { r.serverTotalPoint = [30000, 10000, -10000, -30000][i]; });
    assert.deepEqual(scoreCheck([g], S), { checked: 4, mismatches: 0, examples: [] });
    g.results[0].serverTotalPoint = 50000;
    assert.equal(scoreCheck([g], S).mismatches, 1);
});

test('the rules shown on About are read from the tournament settings', async () => {
    const { gameRulesFromDetail } = await import('../src/mjsoul.mjs');
    const detail_rule = { fandian: 30000, can_jifei: true, dora_count: 3, shiduan: 1, fanfu: 2, time_fixed: 5, time_add: 20 };
    const { hands, draws, extraRound, specialMode, ...basic } = gameRulesFromDetail({ game_mode: { mode: 2, detail_rule } });
    assert.deepEqual(basic, { length: 'South', targetPoints: 30000,
        bust: true, redFives: 3, openTanyao: true, minHan: 2, headBump: false, tripleRonAborts: false, thinkingTime: [5, 20] });
    const none = gameRulesFromDetail({ game_mode: { mode: 11, detail_rule: {} } }); // left out = off
    assert.deepEqual([none.length, none.bust, none.openTanyao, none.minHan], ['East', false, false, 1]);
    assert.equal(gameRulesFromDetail({}), null);

    const get = r => gameRulesFromDetail({ game_mode: { mode: 2, detail_rule: r } });
    assert.equal(hands.kiriage, false);
    assert.deepEqual([hands.doubleYakuman, hands.combinedYakuman, hands.countedYakuman, hands.doubleWindFu], [true, true, true, 4]);
    const strict = get({ have_qieshangmanguan: true, disable_double_yakuman: 1, disable_composite_yakuman: 1, disable_leijiyiman: true,
        disable_double_wind_four_fu: 1, disable_angang_guoshi: 1, enable_renhe: 2 }).hands;
    assert.deepEqual([strict.kiriage, strict.doubleYakuman, strict.combinedYakuman, strict.countedYakuman, strict.doubleWindFu,
        strict.kokushiRobsClosedKan, strict.renhou, strict.pao], [true, false, false, false, 2, false, 'yakuman', 'daisangen, daisuushi']);
    assert.deepEqual([get({ enable_renhe: 1 }).hands.renhou, get({ enable_baopai_extend_settings: 1 }).hands.pao, get({ enable_baopai_extend_settings: 2 }).hands.pao],
        ['mangan', 'daisangen, daisuushi, suukantsu', 'off']);
    assert.deepEqual(draws.abortive, []);
    assert.deepEqual(get({ have_sigangsanle: true, have_jiuzhongjiupai: true, have_helelianzhuang: true }).draws,
        { nagashiMangan: false, abortive: ['four kans', 'nine terminals'], dealerRepeats: ['win'], dealerEnds: [] });

    // a special mode's own rules replace the detailed settings, except in DoraDorara
    const asura = get({ wanxiangxiuluo_mode: 1, have_qieshangmanguan: true });
    assert.deepEqual([asura.specialMode, asura.hands, asura.draws], ['Limitless Asura', null, null]);
    assert.equal(get({ dora3_mode: 1 }).specialMode, 'DoraDorara');
    assert.ok(get({ dora3_mode: 1 }).hands);
    // settings only offered for four players are left out for three
    assert.ok(!('renhou' in gameRulesFromDetail({ game_mode: { mode: 12, detail_rule: {} } }).hands));
});
