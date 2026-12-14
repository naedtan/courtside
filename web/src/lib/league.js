import { useEffect, useState } from 'react'

const SLEEPER = 'https://api.sleeper.app/v1'
const KEY = 'courtside.league'

// Scoring keys the site can apply to projected and past stat lines.
export const SCORABLE = ['pts', 'reb', 'ast', 'stl', 'blk', 'to', 'tpm', 'dd', 'td', 'bonus_pt_40p', 'bonus_pt_50p']

async function sleeper(path) {
  const res = await fetch(SLEEPER + path)
  if (!res.ok) throw new Error(`Sleeper answered ${res.status}. Try again in a minute.`)
  return res.json()
}

/** A Sleeper username's NBA leagues for the season, with their scoring. */
export async function findLeagues(username, season) {
  const user = await sleeper(`/user/${encodeURIComponent(username.trim())}`)
  if (!user?.user_id) throw new Error(`Sleeper has no user named "${username.trim()}". Check the spelling.`)
  const leagues = (await sleeper(`/user/${user.user_id}/leagues/nba/${season}`)) || []
  return {
    username: user.display_name || username.trim(),
    userId: user.user_id,
    leagues: leagues.map((l) => {
      const s = l.scoring_settings || {}
      return {
        id: l.league_id,
        name: l.name,
        teams: l.total_rosters,
        weights: Object.fromEntries(SCORABLE.filter((k) => s[k]).map((k) => [k, Number(s[k])])),
        ignored: Object.keys(s).filter((k) => !SCORABLE.includes(k) && s[k]),
      }
    }),
  }
}

/** The chosen league, remembered in this browser. null means the site's default scoring. */
export function useLeague() {
  const [league, setLeague] = useState(() => {
    try { return JSON.parse(localStorage.getItem(KEY)) } catch { return null }
  })
  useEffect(() => {
    if (league) localStorage.setItem(KEY, JSON.stringify(league))
    else localStorage.removeItem(KEY)
  }, [league])
  return [league, setLeague]
}

// --- rescoring -------------------------------------------------------------------

/** Exact fantasy points for a past game line (needs dd/td, which players.json includes). */
export function gamePoints(g, w) {
  let total = 0
  for (const k of ['pts', 'reb', 'ast', 'stl', 'blk', 'to', 'tpm', 'dd', 'td']) total += (w[k] || 0) * (g[k] || 0)
  if (g.pts >= 40) total += w.bonus_pt_40p || 0
  if (g.pts >= 50) total += w.bonus_pt_50p || 0
  return Math.round(total * 10) / 10
}

const LINEAR = ['pts', 'reb', 'ast', 'stl', 'blk', 'to', 'tpm']

/**
 * Re-express a projection under different weights. Projections were built with
 * `base` weights; the difference on each projected stat is added to the
 * projection and its range. Double-double and bonus weights keep the base values.
 */
export function rescore(row, base, w) {
  let delta = 0
  let sleeperDelta = 0
  for (const k of LINEAR) {
    delta += ((w[k] || 0) - (base[k] || 0)) * (row.stats?.[k] || 0)
    sleeperDelta += ((w[k] || 0) - (base[k] || 0)) * (row.sleeper_stats?.[k] || 0)
  }
  const same = LINEAR.every((k) => (w[k] || 0) === (base[k] || 0))
  const r1 = (x) => Math.round(x * 10) / 10
  return {
    ...row,
    fpts: r1(row.fpts + delta),
    floor: r1(Math.max(0, row.floor + delta)),
    ceiling: r1(row.ceiling + delta),
    // Sleeper's projection is rescored from its own stat line. Older data without one only
    // shows Sleeper's number under the base scoring.
    sleeper_fpts: row.sleeper_fpts == null ? null
      : same ? row.sleeper_fpts
        : row.sleeper_stats ? r1(row.sleeper_fpts + sleeperDelta) : null,
  }
}

export const sameWeights = (a, b) =>
  SCORABLE.every((k) => (a[k] || 0) === (b[k] || 0))
