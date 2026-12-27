// Write the standings the web page reads, from what is in the database:
//   <outDir>/tournaments.json   the tournaments, in config order (the page's menu)
//   <outDir>/data/<id>.json     one tournament's standings
import { writeFileSync, renameSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { buildStandings, scoreCheck } from './scoring.mjs';
import { tournamentScoring } from './config.mjs';
import { rankRuleInfo } from './mjsoul.mjs';

function writeJson(file, value) {
    const tmp = file + '.tmp';
    writeFileSync(tmp, JSON.stringify(value));
    renameSync(tmp, file); // readers never see a half-written file
}

// The rules read from Mahjong Soul for a tournament, as stored by the tracker (or null).
export function storedRules(db, id) {
    const raw = db.meta('rules:' + id);
    return raw ? JSON.parse(raw) : null;
}

export function writeStandings(db, cfg) {
    const writtenAt = new Date().toISOString();
    mkdirSync(join(cfg.outDir, 'data'), { recursive: true });
    const index = [];
    for (const t of cfg.tournaments) {
        const rules = storedRules(db, t.id);
        const scoring = tournamentScoring(t, rules);
        const overridden = Object.keys(t.overrides).length > 0;
        const games = db.games(t.id);
        const check = scoreCheck(games, scoring);
        // when this tournament was last checked successfully (null until it has been)
        const updatedAt = db.meta('checkedAt:' + t.id);
        const data = {
            updatedAt,
            contest: { id: t.id, name: db.meta('contestName:' + t.id) || '' },
            scoring,
            // the tournament's other settings, for About (null until they have been read)
            rules: rules && rules.game ? { ...rules.game, players: rules.players, ranking: rankRuleInfo(rules.rankRule) } : null,
            // where the rules came from, and whether they reproduce the game's own scores
            rulesSource: overridden ? 'config' : rules ? 'mahjongsoul' : 'default',
            scoreCheck: { checked: check.checked, mismatches: check.mismatches },
            // with no overrides, each game's score is Mahjong Soul's own
            scores: overridden ? 'calculated' : 'mahjongsoul',
            gameCount: games.length,
            players: buildStandings(games, scoring, { useServerScore: !overridden }),
        };
        writeJson(join(cfg.outDir, 'data', t.id + '.json'), data);
        const lead = data.players[0] && data.players[0].best ? data.players[0] : null;
        index.push({ id: t.id, name: data.contest.name, streakLength: scoring.streakLength, gameCount: data.gameCount,
            players: data.players.length, updatedAt,
            uma: scoring.uma, startingPoints: scoring.startingPoints, returnPoints: scoring.returnPoints,
            lastGameAt: games.length ? games[games.length - 1].endTime : null,
            leader: lead && { nickname: lead.nickname, best: lead.best.total },
            check, file: `data/${t.id}.json` });
    }
    // a tournament taken out of config.json leaves the site too (its games stay in the database)
    const listed = new Set(cfg.tournaments.map(t => t.id + '.json'));
    for (const file of readdirSync(join(cfg.outDir, 'data')))
        if (/^\d+\.json$/.test(file) && !listed.has(file)) rmSync(join(cfg.outDir, 'data', file));
    writeJson(join(cfg.outDir, 'tournaments.json'), {
        writtenAt,
        tournaments: index.map(({ check, ...rest }) => rest),
    });
    return index;
}
