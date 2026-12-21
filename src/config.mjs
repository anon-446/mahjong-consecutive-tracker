// Settings: config.json (safe to commit) plus secrets from mjsoul.env / .env / the environment.
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

export function readEnvFile(file) {
    const env = {};
    if (!existsSync(file)) return env;
    for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) {
        const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
        if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
    }
    return env;
}

// Used only until a tournament's own rules have been read from Mahjong Soul.
export const DEFAULT_SCORING = {
    streakLength: 5,          // "consecutive N"
    uma: [15, 5, -5, -15],    // by placement, in thousands of points
    startingPoints: 25000,    // points each player starts with
    returnPoints: 25000,      // "kaeshi"; oka = (return - starting) * players, paid to 1st
};

// config.json:
//   { "tournaments": [ 635535, { "id": 123456, "streakLength": 6, "scoring": { "uma": [20, 10, -10, -20] } } ] }
// A tournament is an ID, or an object with optional streakLength and scoring overrides
// (uma, startingPoints, returnPoints), which win over the rules read from Mahjong Soul.
// Without its own streakLength a tournament uses the N from its ranking rule ("best N in a
// row") once that has been read, and the top-level streakLength until then.
// The older form { "contestId": 635535, "scoring": {...} } still works.
export function normalizeTournaments(cfg, envIds) {
    const shared = { ...(cfg.scoring || {}) };
    const sharedN = cfg.streakLength ?? shared.streakLength ?? DEFAULT_SCORING.streakLength;
    delete shared.streakLength;
    let list = envIds ? envIds : cfg.tournaments || (cfg.contestId ? [cfg.contestId] : []);
    const seen = new Set();
    return list.map(t => (typeof t === 'object' ? t : { id: t })).map(t => {
        const id = Number(t.id);
        if (!(id > 0)) throw new Error('Each tournament needs a numeric id: ' + JSON.stringify(t));
        if (seen.has(id)) throw new Error(`Tournament ${id} is listed twice.`);
        seen.add(id);
        const own = t.streakLength ?? (t.scoring && t.scoring.streakLength);
        const streakLength = own == null ? null : Number(own);
        const defaultStreak = Number(sharedN);
        for (const n of [streakLength ?? 1, defaultStreak])
            if (!(n >= 1)) throw new Error(`streakLength for tournament ${id} must be 1 or more`);
        const overrides = { ...shared, ...(t.scoring || {}) };
        delete overrides.streakLength;
        return { id, streakLength, defaultStreak, overrides };
    });
}

// Scoring for one tournament: defaults <- rules from Mahjong Soul <- config overrides.
export function tournamentScoring(t, rules) {
    const { players, rankRule, game, streakLength: serverN, ...fromServer } = rules || {};
    const streakLength = t.streakLength ?? serverN ?? t.defaultStreak ?? DEFAULT_SCORING.streakLength;
    return { ...DEFAULT_SCORING, ...fromServer, ...t.overrides, streakLength };
}

export function loadConfig(root) {
    const env = { ...readEnvFile(join(root, 'mjsoul.env')), ...readEnvFile(join(root, '.env')), ...process.env };
    const file = join(root, 'config.json');
    const cfg = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    if (process.env.STREAK_N) cfg.streakLength = Number(process.env.STREAK_N);
    const envIds = env.CONTEST_ID ? String(env.CONTEST_ID).split(',').map(s => Number(s.trim())) : null;
    return {
        root,
        token: env.MJS_ACCESS_TOKEN,
        loginType: Number(env.MJS_LOGIN_TYPE || 7),
        base: (env.MJS_BASE || 'https://mahjongsoul.game.yo-star.com').replace(/\/$/, ''),
        gateway: env.MJS_GATEWAY || null,
        routeId: env.MJS_ROUTE_ID || 'en-2',
        tournaments: normalizeTournaments(cfg, envIds),
        pollSeconds: Number(env.POLL_SECONDS || cfg.pollSeconds || 300),
        dbPath: resolve(root, cfg.dbPath || 'data/tracker.sqlite'),
        outDir: resolve(root, cfg.outDir || 'public'),
    };
}
