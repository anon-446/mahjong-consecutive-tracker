# Mahjong Soul consecutive tracker

Watches one Mahjong Soul tournament, saves every finished game to SQLite, and works out each
player's **best N-game streak** (highest total over N games in a row) and their **current**
last N-1 games. Scores are raw points plus uma (and oka, if set). Needs Node 22.13 or later;
there are no packages to install.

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

2. Set `contestId` in `config.json` to the tournament ID shown in the game.

## Run

```powershell
npm run once     # check once, then exit
npm start        # check every pollSeconds (default 300), forever
npm run build    # rewrite public/data.json from the database only (e.g. after changing scoring)
npm test
```

New games go to `data/tracker.sqlite`; standings go to `public/data.json`.

## Settings (`config.json`)

| Key | Default | Meaning |
| --- | --- | --- |
| `contestId` | | Tournament ID shown in the game |
| `pollSeconds` | 300 | How often to check for finished games |
| `scoring.streakLength` | 5 | N in "consecutive N" |
| `scoring.uma` | `[15, 5, -5, -15]` | Uma by placement, in thousands |
| `scoring.startingPoints` | 25000 | Starting points |
| `scoring.returnPoints` | 25000 | Return points; above starting points, the difference x 4 is oka for 1st |

Score per game = (final points - returnPoints) / 1000 + uma (+ oka for 1st). Ties in points
go to the earlier seat, as in Mahjong Soul. Scoring is worked out from raw points each time,
so changing these settings and running `npm run build` re-scores every stored game.

## Deploy (GitHub Actions + GitHub Pages, free for public repos)

- `.github/workflows/track.yml` runs every 5 minutes (GitHub may start it a few minutes late).
  It restores `tracker.sqlite` from the `data` branch, fetches new games, and force-pushes
  `tracker.sqlite` and `data.json` back to `data` as a single commit.
- `.github/workflows/pages.yml` publishes `public/` to GitHub Pages when it changes on `main`.
  On `<owner>.github.io/<repo>/` the page reads `data.json` from the `data` branch.

One-time setup on GitHub:

1. Settings > Secrets and variables > Actions: add `MJS_ACCESS_TOKEN` and `MJS_LOGIN_TYPE`
   with the values from `mjsoul.env`.
2. Settings > Pages: set Source to "GitHub Actions".
3. Actions tab: run "track" once by hand, then "pages".

If the token expires, the track runs fail (GitHub emails the repo owner). Save a new token
and update the `MJS_ACCESS_TOKEN` secret.

## Credits

`vendor/mjs2tenhou.cjs` is from `mahjong-review/mjsoul-to-tenhou`, which adapts
[Equim-chan/tensoul](https://github.com/Equim-chan/tensoul) (MIT, `vendor/LICENSE.tensoul`).
