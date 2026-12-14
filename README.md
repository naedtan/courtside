# Courtside

Tonight's fantasy projections for your Sleeper points league, on one screen.

- **Slate:** every player in the day's games, ranked by projected fantasy points, with a likely range (10th to 90th percentile) and Sleeper's own projection for comparison. Filter by game, position or name; sort by any stat.
- **Player:** the projection broken down by stat, and the last 10 games against it.
- **Scoring:** Sleeper default, your league's settings imported by league ID, or your own edits.

Everything comes from Sleeper's public API. There is no NBA.com dependency.

## Run it

```bash
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
python server.py              # http://127.0.0.1:8000

cd web && npm install
npm run dev                   # http://localhost:5173 (proxies /api to :8000)
```

The first start downloads two seasons of box scores from Sleeper into `model/data/` (a couple of minutes); the page waits and fills in by itself. For one process in production, `cd web && npm run build`, then `python server.py` serves the site too.

## How it works

```
model/     projection model: minutes x per-minute rates, blended with LightGBM (see model/README.md)
app/       FastAPI server around the model
  data.py    re-downloads Sleeper data every hour in the background (REFRESH_MINUTES)
  slates.py  runs project_slate(date, scoring) off the request path and caches it
  main.py    /api/state, /api/slate, /api/players/{id}, /api/sleeper/league/{id}, /api/refresh
web/       React + Vite + Tailwind + TanStack Query
tests/     pytest
```

A projection refits the model on the latest games, which takes 10 to 20 seconds, so it never runs inside a request. The first visit for a date and scoring starts a background job and the page polls until it's done. Results are saved in `.cache/slates/` with the data version they were built from. When new box scores or injury news arrive, the old projections stay on screen, marked as updating, while new ones are computed. Different scoring settings are cached separately.

Settings (environment variables): `SEASON` (Sleeper season year, default 2026 = 2026-27), `REFRESH_MINUTES` (60), `AUTO_REFRESH=0` to never download.

## Tests

```bash
pytest
cd web && npm run lint && npm run build
```
