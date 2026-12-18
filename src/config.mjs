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

export const DEFAULT_SCORING = {
    streakLength: 5,          // "consecutive N"
    uma: [15, 5, -5, -15],    // by placement, in thousands of points
    startingPoints: 25000,    // points each player starts with
    returnPoints: 25000,      // "kaeshi"; oka = (return - starting) * players, paid to 1st
};

export function loadConfig(root) {
    const env = { ...readEnvFile(join(root, 'mjsoul.env')), ...readEnvFile(join(root, '.env')), ...process.env };
    const file = join(root, 'config.json');
    const cfg = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
    const scoring = { ...DEFAULT_SCORING, ...(cfg.scoring || {}) };
    if (process.env.STREAK_N) scoring.streakLength = Number(process.env.STREAK_N);
    if (!(scoring.streakLength >= 1)) throw new Error('scoring.streakLength must be 1 or more');
    return {
        root,
        token: env.MJS_ACCESS_TOKEN,
        loginType: Number(env.MJS_LOGIN_TYPE || 7),
        base: (env.MJS_BASE || 'https://mahjongsoul.game.yo-star.com').replace(/\/$/, ''),
        gateway: env.MJS_GATEWAY || null,
        routeId: env.MJS_ROUTE_ID || 'en-2',
        contestId: Number(env.CONTEST_ID || cfg.contestId || 0),
        pollSeconds: Number(env.POLL_SECONDS || cfg.pollSeconds || 300),
        dbPath: resolve(root, cfg.dbPath || 'data/tracker.sqlite'),
        outFile: resolve(root, cfg.outFile || 'public/data.json'),
        scoring,
    };
}
