# Courtside

Fantasy projections for your Sleeper points league, on one screen.

- **Slate:** every player in the day's games, ranked by projected fantasy points, with a likely range (10th to 90th percentile) and Sleeper's own projection for comparison. Filter by game, position or name; sort by any stat.
- **Player:** the projection by stat, and the last 10 games against it.
- **Your league:** type your Sleeper username, pick a league, and projections and past games are rescored for it. The browser remembers it.
- **Refresh:** a button that re-runs the model, for late injury news.

## How it works

There is no server. A GitHub Action does the heavy work and the site is static files on Vercel.

```
model/                         projection model (see model/README.md)
pipeline/build.py              fetch new Sleeper data, project the next 3 days, write JSON
.github/workflows/projections.yml   runs build.py every 3 hours and on demand, commits web/public/data/
web/                           React + Vite + Tailwind site, reads web/public/data/*.json
web/api/refresh.js             Vercel function behind the Refresh button: starts the Action
```

1. Every 3 hours, or when you press **Refresh** (or **Run workflow** on the Action), the Action downloads the current week from Sleeper (older weeks are cached), refits the model and projects each upcoming day. That takes about 1 to 2 minutes.
2. It commits the new JSON to `main`, and Vercel redeploys in about a minute.
3. The site notices the new data and reloads it. Every PR gets its own Vercel preview.

## Setup (once)

1. **Default scoring (optional):** the model runs with Sleeper's default scoring. To make your league the default for everyone, add a GitHub Actions variable `SLEEPER_LEAGUE_ID` (Settings, Secrets and variables, Actions, Variables). Anyone can still pick their own league on the site.
2. **Vercel:** import the repo at vercel.com/new, set **Root Directory** to `web` (the framework is detected as Vite), and deploy.
3. **Refresh button:** create a [fine-grained GitHub token](https://github.com/settings/personal-access-tokens/new) for this repo only, with **Actions: Read and write**. In Vercel, add the environment variables `GITHUB_TOKEN` (that token) and `GITHUB_REPO` (`naedtan/courtside`), then redeploy.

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
