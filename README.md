# Courtside

Fantasy projections for your Sleeper points league, on one screen.

- **Projections:** every player in the day's games, or the rest of the fantasy week, ranked by projected fantasy points, with a likely range (10th to 90th percentile) and Sleeper's own projection for comparison. Filter by game, position or name; sort by any stat.
- **Player:** the projection by stat, and the last 10 games against it.
- **Your league:** type your Sleeper username, pick a league, and projections and past games are rescored for it. The browser remembers it.
- **Refresh:** a button that re-runs the model, for late injury news.
- **Phone alerts:** a push notification when a player on your roster changes injury status, and in Lock-In leagues when a starter's last game is worth locking.

## How it works

There is no server. A GitHub Action does the heavy work and the site is static files on Vercel.

```
model/                         projection model (see model/README.md)
pipeline/build.py              fetch new Sleeper data, project the next 8 days, write JSON
pipeline/alerts.py             push roster alerts to your phone through ntfy
.github/workflows/projections.yml   runs build.py every 3 hours, on demand and on every push to main, then deploys to Vercel
web/                           React + Vite + Tailwind site, reads /data/*.json
web/api/refresh.js             Vercel function behind the Refresh button: starts the Action
```

1. Every 3 hours, on every merge to `main`, or when you press **Refresh** (or **Run workflow** on the Action), the Action downloads the current week from Sleeper (older weeks are cached), trains the model once and projects each upcoming day.
2. It builds the site with that data and deploys it to Vercel production with the Vercel CLI. The data is never committed to git, and Vercel's own deploys from `main` are turned off in `web/vercel.json` so a deploy without data can't replace it.
3. The site notices the new data and reloads it. Every PR still gets a Vercel preview; previews read their data from production.

## Setup (once)

1. **Default scoring (optional):** the model runs with Sleeper's default scoring. To make your league the default for everyone, add a GitHub Actions variable `SLEEPER_LEAGUE_ID` (Settings, Secrets and variables, Actions, Variables). Anyone can still pick their own league on the site.
2. **Vercel:** import the repo at vercel.com/new, set **Root Directory** to `web` (the framework is detected as Vite), and deploy.
3. **Deploys from the Action:** create a token at vercel.com/account/tokens scoped to the team that owns the project. In GitHub, go to Settings, Environments, New environment, name it `production`, set **Deployment branches** to `main` only, and add the token there as the secret `VERCEL_TOKEN`. Only runs from `main` can read it. The team and project IDs in `projections.yml` are identifiers, not secrets.
4. **Refresh button:** create a [fine-grained GitHub token](https://github.com/settings/personal-access-tokens/new) for this repo only, with **Actions: Read and write**. In Vercel, add the environment variables `GITHUB_TOKEN` (that token) and `GITHUB_REPO` (`naedtan/courtside`), then redeploy.
5. **Phone alerts (optional):** install the free [ntfy](https://ntfy.sh) app and subscribe to a topic name nobody could guess, such as `courtside-` plus a long random string. Anyone who knows the name can read the alerts. Add it as the Actions secret `NTFY_TOPIC`, and add the variable `SLEEPER_USERNAME` (your Sleeper username) next to `SLEEPER_LEAGUE_ID`, which alerts also need. Times are shown in Asia/Bangkok unless you set a variable `ALERT_TZ`. Each run sends only what changed; the first run sends one message to confirm alerts are on.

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
