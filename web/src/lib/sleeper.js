import { useQuery } from '@tanstack/react-query'

const BASE = 'https://api.sleeper.app/v1'

export async function sleeper(path) {
  const res = await fetch(BASE + path)
  if (!res.ok) throw new Error(`Sleeper answered ${res.status}. Try again in a minute.`)
  return res.json()
}

export function useSleeperMatchup(leagueId, userId, week) {
  return useQuery({
    queryKey: ['sleeper-matchup', leagueId, week],
    enabled: !!(leagueId && userId && week),
    staleTime: 2 * 60_000,
    queryFn: async () => {
      const [league, rosters, users, matchups] = await Promise.all([
        sleeper(`/league/${leagueId}`), sleeper(`/league/${leagueId}/rosters`),
        sleeper(`/league/${leagueId}/users`), sleeper(`/league/${leagueId}/matchups/${week}`),
      ])
      const mine = rosters.find((r) => r.owner_id === userId || (r.co_owners || []).includes(userId))
      if (!mine) throw new Error("You don't have a team in this league.")
      const myMatch = (matchups || []).find((m) => m.roster_id === mine.roster_id)
      if (!myMatch?.matchup_id) throw new Error(`No matchup for week ${week} yet (a bye, or the schedule isn't out).`)
      const oppMatch = matchups.find((m) => m.matchup_id === myMatch.matchup_id && m.roster_id !== mine.roster_id)
      const oppRoster = rosters.find((r) => r.roster_id === oppMatch?.roster_id)
      const team = (roster, match) => {
        const user = users.find((u) => u.user_id === roster?.owner_id)
        return {
          name: user?.metadata?.team_name || user?.display_name || 'Opponent',
          owner: user?.display_name,
          slots: (league.roster_positions || []).filter((p) => p !== 'BN' && p !== 'IR'),
          benchSlots: (league.roster_positions || []).filter((p) => p === 'BN').length,
          irSlots: league.settings?.reserve_slots || 0,
          starters: match?.starters || [],
          players: match?.players || roster?.players || [],
          reserve: roster?.reserve || [],
          points: match?.players_points || {},
        }
      }
      return {
        // Sleeper's API doesn't name Lock-In mode; game_mode 1 is what Lock-In leagues report.
        lockIn: league.settings?.game_mode === 1,
        me: team(mine, myMatch),
        opp: oppMatch ? team(oppRoster, oppMatch) : null,
      }
    },
  })
}
