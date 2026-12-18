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
