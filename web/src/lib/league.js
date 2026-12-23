import { useEffect, useState } from 'react'
import { sleeper } from './sleeper'

const KEY = 'courtside.league'

export const SCORABLE = ['pts', 'reb', 'ast', 'stl', 'blk', 'to', 'tpm', 'dd', 'td', 'tf', 'ff', 'bonus_pt_40p', 'bonus_pt_50p']

export const leagueWeights = (s = {}) => Object.fromEntries(SCORABLE.filter((k) => s[k]).map((k) => [k, Number(s[k])]))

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
        weights: leagueWeights(s),
        ignored: Object.keys(s).filter((k) => !SCORABLE.includes(k) && s[k]),
      }
    }),
  }
}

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


export function gamePoints(g, w) {
  let total = 0
  for (const k of ['pts', 'reb', 'ast', 'stl', 'blk', 'to', 'tpm', 'dd', 'td', 'tf', 'ff']) total += (w[k] || 0) * (g[k] || 0)
  if (g.pts >= 40) total += w.bonus_pt_40p || 0
  if (g.pts >= 50) total += w.bonus_pt_50p || 0
  return Math.round(total * 10) / 10
}

const PROJECTED = ['pts', 'reb', 'ast', 'stl', 'blk', 'to', 'tpm', 'dd', 'td', 'bonus_pt_40p', 'bonus_pt_50p']

export function rescore(row, base, w) {
  let delta = 0
  let sleeperDelta = 0
  for (const k of PROJECTED) {
    delta += ((w[k] || 0) - (base[k] || 0)) * (row.stats?.[k] || 0)
    sleeperDelta += ((w[k] || 0) - (base[k] || 0)) * (row.sleeper_stats?.[k] || 0)
  }
  const same = PROJECTED.every((k) => (w[k] || 0) === (base[k] || 0))
  const r1 = (x) => Math.round(x * 10) / 10
  return {
    ...row,
    fpts: r1(row.fpts + delta),
    floor: r1(Math.max(0, row.floor + delta)),
    ceiling: r1(row.ceiling + delta),
    sleeper_fpts: row.sleeper_fpts == null ? null
      : same ? row.sleeper_fpts
        : row.sleeper_stats ? r1(row.sleeper_fpts + sleeperDelta) : null,
  }
}

export const sameWeights = (a, b) =>
  SCORABLE.every((k) => (a[k] || 0) === (b[k] || 0))
