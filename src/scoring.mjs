// Placement and uma-adjusted score for one game, and the best / current N-game windows.

// Placements from final points. Ties go to the earlier seat (East first), as in Mahjong Soul.
export function placements(results) {
    const order = [...results].sort((a, b) => b.points - a.points || a.seat - b.seat);
    const rank = new Map(order.map((r, i) => [r.seat, i + 1]));
    return results.map(r => ({ ...r, rank: rank.get(r.seat) }));
}

// Score in thousands, to one decimal: (points - return) / 1000 + uma[rank] (+ oka for 1st).
export function gameScore(points, rank, scoring, players = scoring.uma.length) {
    const oka = (scoring.returnPoints - scoring.startingPoints) * players;
    const tenths = Math.round((points - scoring.returnPoints) / 100)
        + Math.round((scoring.uma[rank - 1] || 0) * 10)
        + (rank === 1 ? Math.round(oka / 100) : 0);
    return tenths / 10;
}

const sum = games => Math.round(games.reduce((t, g) => t + g.score * 10, 0)) / 10;

// Mahjong Soul's own score for a result (total_point is in points), or null if it has none.
const serverScore = r => (r.serverTotalPoint == null ? null : Math.round(r.serverTotalPoint / 100) / 10);

// Compare the score worked out from the rules with Mahjong Soul's own, for every result.
// Returns { checked, mismatches, examples: [{ uuid, seat, points, ours, server }] }.
export function scoreCheck(games, scoring) {
    let checked = 0, mismatches = 0;
    const examples = [];
    for (const game of games) {
        for (const r of placements(game.results)) {
            const server = serverScore(r);
            if (server == null) continue;
            checked++;
            const ours = gameScore(r.points, r.rank, scoring, game.results.length);
            if (ours !== server) {
                mismatches++;
                if (examples.length < 5) examples.push({ uuid: game.uuid, seat: r.seat, points: r.points, ours, server });
            }
        }
    }
    return { checked, mismatches, examples };
}

// games: [{ uuid, endTime, results: [{ seat, accountId, nickname, points, serverTotalPoint? }] }] in any order.
// useServerScore: take Mahjong Soul's own score where a result has one (else work it out).
// Returns one entry per player, best streak first.
export function buildStandings(games, scoring, { useServerScore = false } = {}) {
    const n = scoring.streakLength;
    const byPlayer = new Map();
    const sorted = [...games].sort((a, b) => a.endTime - b.endTime || (a.uuid < b.uuid ? -1 : 1));
    for (const game of sorted) {
        for (const r of placements(game.results)) {
            if (!r.accountId) continue; // AI seats
            let p = byPlayer.get(r.accountId);
            if (!p) byPlayer.set(r.accountId, p = { accountId: r.accountId, nickname: r.nickname, games: [] });
            p.nickname = r.nickname || p.nickname; // keep the latest name
            p.games.push({ uuid: game.uuid, endTime: game.endTime, seat: r.seat, rank: r.rank, points: r.points,
                score: (useServerScore ? serverScore(r) : null) ?? gameScore(r.points, r.rank, scoring, game.results.length) });
        }
    }
    const players = [];
    for (const p of byPlayer.values()) {
        let best = null;
        for (let i = 0; i + n <= p.games.length; i++) {
            const window = p.games.slice(i, i + n);
            const total = sum(window);
            if (!best || total > best.total) best = { total, games: window };
        }
        const recent = n > 1 ? p.games.slice(-(n - 1)) : [];
        const current = { total: sum(recent), games: recent };
        players.push({
            accountId: p.accountId,
            nickname: p.nickname,
            gamesPlayed: p.games.length,
            best,
            current,
            // score the next game needs so that current + next beats the best window
            neededToBeatBest: best && recent.length === n - 1 ? Math.round((best.total - current.total) * 10) / 10 : null,
        });
    }
    players.sort((a, b) => (b.best ? b.best.total : -Infinity) - (a.best ? a.best.total : -Infinity)
        || b.gamesPlayed - a.gamesPlayed || a.nickname.localeCompare(b.nickname));
    return players;
}
