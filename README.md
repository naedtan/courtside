# Courtside

Fantasy projections for your Sleeper points league, on one screen.

- **Home:** tonight's games with tip-off times, the top projections, and once you pick your league, your matchup score, chance to win and which of your players play tonight.
- **Projections:** every player in the day's games, or the rest of the fantasy week, ranked by projected fantasy points, with a likely range (10th to 90th percentile) and Sleeper's own projection for comparison. Filter by game, position or name; sort by any stat.
- **Player:** the projection by stat, and the last 10 games against it.
- **Track record:** our projections and Sleeper's, both saved before tip-off, against what each player scored.
- **Your league:** type your Sleeper username, pick a league, and projections and past games are rescored for it. The browser remembers it.
- **Refresh:** a button that re-runs the model, for late injury news.

## How it works

There is no server. A GitHub Action does the heavy work and the site is static files on Vercel.

```
model/                         projection model (see model/README.md)
pipeline/build.py              fetch new Sleeper data, project the next 8 days, write JSON
.github/workflows/projections.yml   runs build.py every 3 hours, on demand and on every push to main, then deploys to Vercel
pipeline/record.py             save projections before tip-off, score them after the games
track-record/                  starting files for the track-record branch
web/                           React + Vite + Tailwind site, reads /data/*.json
web/api/refresh.js             Vercel function behind the Refresh button: starts the Action
```

1. Every 3 hours, on every merge to `main`, or when you press **Refresh** (or **Run workflow** on the Action), the Action downloads the current week from Sleeper (older weeks are cached), trains the model once and projects each upcoming day.
2. It builds the site with that data and deploys it to Vercel production with the Vercel CLI. The site's data is never committed to git, and Vercel's own deploys from `main` are turned off in `web/vercel.json` so a deploy without data can't replace it.
3. The site notices the new data and reloads it. Every PR still gets a Vercel preview; previews read their data from production.
4. A second job commits the projections it saved to the [`track-record`](https://github.com/naedtan/courtside/tree/track-record) branch. Each game's projections are replaced until tip-off and then kept, so the branch history is public proof of what was projected before the game. The job creates the branch on its first run.

## Setup (once)

1. **Default scoring (optional):** the model runs with Sleeper's default scoring. To make your league the default for everyone, add a GitHub Actions variable `SLEEPER_LEAGUE_ID` (Settings, Secrets and variables, Actions, Variables). Anyone can still pick their own league on the site.
2. **Vercel:** import the repo at vercel.com/new, set **Root Directory** to `web` (the framework is detected as Vite), and deploy.
3. **Deploys from the Action:** create a token at vercel.com/account/tokens scoped to the team that owns the project. In GitHub, go to Settings, Environments, New environment, name it `production`, set **Deployment branches** to `main` only, and add the token there as the secret `VERCEL_TOKEN`. Only runs from `main` can read it. The team and project IDs in `projections.yml` are identifiers, not secrets.
4. **Refresh button:** create a [fine-grained GitHub token](https://github.com/settings/personal-access-tokens/new) for this repo only, with **Actions: Read and write**. In Vercel, add the environment variables `GITHUB_TOKEN` (that token), `GITHUB_REPO` (`naedtan/courtside`) and `REFRESH_KEY` (a long random string, e.g. from `openssl rand -hex 24`), then run the **Update projections** Action to redeploy. Vercel’s own Redeploy button builds without data, so production refuses it. The first time you press **Refresh**, the site asks for that key and remembers it in your browser. Without the key, the button does nothing, so visitors can't start runs.

## Run locally

```bash
pip install -r requirements.txt
python pipeline/build.py          # writes web/public/data (first run downloads ~100 MB from Sleeper)
cd web && npm install && npm run dev
```

The Refresh button needs Vercel; locally, re-run `build.py` instead.

## Tests

```bash
pytest
cd web && npm run lint && npm run build
```
