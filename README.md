# Mahjong Soul consecutive tracker

Watches one or more Mahjong Soul tournaments, saves every finished game to SQLite, and works out
each player's **best N-game streak** (highest total over N games in a row) and their **current**
last N-1 games. Each tournament's scoring rules (uma, starting and return points) are read from
its own settings in Mahjong Soul. Needs Node 22.13 or later; the tracker needs no packages
(esbuild, a dev dependency, only minifies the site when it is deployed).

## Setup

1. Put the login token in `mjsoul.env` next to this README (same format as
   `mahjong-review/mjsoul-to-tenhou/mjsoul.env`). It is git-ignored; never commit it.

   ```
   MJS_BASE=https://mahjongsoul.game.yo-star.com
   MJS_LOGIN_TYPE=...
   MJS_ACCESS_TOKEN=...
   ```

   Mahjong Soul allows one session per account, so the tracker logs that account out of any
   open game client. Use an alt account for the tracker.

2. List the tournament IDs shown in the game under `tournaments` in `config.json`.

## Run

```powershell
npm run once     # check once, then exit
npm start        # check every pollSeconds (default 300), forever
npm run build    # rewrite the standings from the database only (e.g. after changing settings)
npm test
```

New games go to `data/tracker.sqlite`. Standings go to `public/tournaments.json` (the list of
tournaments) and `public/data/<id>.json` (one per tournament). `npm run serve` shows the site at
http://localhost:8080/. The site is a single page (`public/index.html`), and the address picks the
view: the list of tournaments, a leaderboard (`#t<id>`), or About (`#t<id>/about`, or `#about`).
`tournament.html` and `about.html` only redirect old links.

## Settings (`config.json`)

```json
{
  "tournaments": [
    { "id": 635535 },
    { "id": 123456, "streakLength": 6, "scoring": { "uma": [20, 10, -10, -20] } }
  ],
  "streakLength": 5,
  "pollSeconds": 300
}
```

| Key | Default | Meaning |
| --- | --- | --- |
| `tournaments` | | Tournament IDs shown in the game, in the order of the page's menu. An entry is an ID, or an object with `id` and optional `streakLength` and `scoring`. |
| `streakLength` | 5 | N in "consecutive N", for tournaments that set none in config.json and whose Mahjong Soul ranking rule isn't "best N games in a row" (that rule's N is used automatically) |
| `pollSeconds` | 300 | How often `npm start` checks for finished games |
| `scoring` (per tournament, or top level for all) | from Mahjong Soul | Overrides: `uma` (by placement, in thousands), `startingPoints`, `returnPoints` |

The older form `{ "contestId": 635535 }` still works. `CONTEST_ID` (comma-separated) overrides
the list.

**Scoring.** Score per game = (final points - return points) / 1000 + uma, plus oka for 1st
(return minus starting points, times the number of players). Ties in points go to the earlier
seat, as in Mahjong Soul. The rules come from the tournament's settings (`GameDetailRule`:
`init_point` is the starting points, `jingsuanyuandian` the return points, `shunweima_2..4` the
uma for 2nd to 4th; `fandian` is the points 1st needs to end the game and is not part of the
score). Every run compares the scores worked out from these rules with Mahjong Soul's own for
each stored result and logs any that differ. Unless `scoring` is overridden, the page uses
Mahjong Soul's own score for each game; with an override, scores are worked out from the
settings, so `npm run build` re-scores every stored game.

## Deploy (GitHub Actions + GitHub Pages)

`.github/workflows/track.yml` runs whenever cron-job.org starts it (every 5 minutes, see below),
and on every push to `main` that changes `config.json`, `src/`, `public/` or the deploy itself. It restores
`tracker.sqlite` from the `data` branch, fetches new games for every tournament, force-pushes
`tracker.sqlite`, `tournaments.json` and `data/<id>.json` back to `data` as a single commit,
and deploys a minified copy of `public/` (`scripts/minify.mjs`) with those standings to GitHub
Pages, so a run shows on the site at once.
If the fetch fails, the site is still deployed with the last standings and the run is marked
failed.

To add or change a tournament, edit `tournaments` in `config.json` and push to `main`; the run
that starts fetches it. A tournament taken off the list keeps its games in the database, so adding
it back needs no download.

One-time setup on GitHub:

1. Settings > Secrets and variables > Actions: add `MJS_ACCESS_TOKEN` and `MJS_LOGIN_TYPE`
   with the values from `mjsoul.env`.
2. Settings > Pages: set Source to "GitHub Actions".
3. Actions tab: run "track" once by hand.
4. Start it every 5 minutes from cron-job.org. GitHub's own `schedule:` trigger started runs only
   now and then, so the workflow doesn't use it.
   - Token: Settings > Developer settings > Fine-grained tokens. Repository access "Only select
     repositories" (this one), then Add permissions > Actions > **Read and write**.
   - Job: URL `https://api.github.com/repos/anon-446/mahjong-consecutive-tracker/actions/workflows/track.yml/dispatches`,
     schedule `4,9,14,19,24,29,34,39,44,49,54,59 * * * *`, method POST, body `{"ref":"main"}`,
     headers `Authorization: Bearer <token>`, `Accept: application/vnd.github+json`,
     `X-GitHub-Api-Version: 2022-11-28`. A good call returns 204. Turn on failure emails so an
     expired token shows up.

If the token expires, the track runs fail (GitHub emails the repo owner). Save a new token
and update the `MJS_ACCESS_TOKEN` secret.

## Credits

The Mahjong Soul protocol code (`src/proto.mjs`) is adapted from `mahjong-review/mjsoul-to-tenhou`.
