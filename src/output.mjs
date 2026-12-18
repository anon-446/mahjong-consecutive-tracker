// Write the standings the web page reads, from what is in the database.
import { writeFileSync, renameSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { buildStandings } from './scoring.mjs';

export function writeStandings(db, cfg) {
    const games = db.games(cfg.contestId);
    const data = {
        updatedAt: new Date().toISOString(), // time of the last successful check
        contest: { id: cfg.contestId, name: db.meta('contestName') || '' },
        scoring: cfg.scoring,
        gameCount: games.length,
        players: buildStandings(games, cfg.scoring),
    };
    mkdirSync(dirname(cfg.outFile), { recursive: true });
    const tmp = cfg.outFile + '.tmp';
    writeFileSync(tmp, JSON.stringify(data));
    renameSync(tmp, cfg.outFile); // readers never see a half-written file
    return data;
}
