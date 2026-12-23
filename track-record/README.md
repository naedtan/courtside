# Courtside track record

Courtside's projections and Sleeper's, saved before tip-off. The "Update projections" Action on `main` adds to this branch on every run, and the commit history shows when each number was saved.

- `days/<date>.json` has one entry per game, with its tip-off time, when the projections were made (`made_at`), the scoring used (`weights`) and both projections for every player.
- A game's entry is replaced by newer projections until tip-off, then never again.
- Results aren't stored here. The site scores every night against Sleeper's box scores, so stat corrections count.

2026-12-14 comes from the projections committed to `main` in c0f1ab6, before that night's games. Projections for 2026-12-15 to the first run on this branch weren't kept.
