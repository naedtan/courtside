import { useEffect, useState } from 'react'

// Sleeper's default NBA points scoring (mirrors model/scoring.py).
export const SLEEPER_DEFAULT = {
  pts: 0.5, reb: 1, ast: 1, stl: 2, blk: 2, to: -1, tpm: 0.5,
  dd: 1, td: 2, bonus_pt_40p: 2, bonus_pt_50p: 2,
}

// The keys the model can score, in the order the editor shows them.
export const FIELDS = [
  ['pts', 'Point'], ['reb', 'Rebound'], ['ast', 'Assist'], ['stl', 'Steal'], ['blk', 'Block'],
  ['to', 'Turnover'], ['tpm', '3-pointer made'], ['oreb', 'Offensive rebound'],
  ['fga', 'Field goal attempt'], ['fta', 'Free throw attempt'],
  ['dd', 'Double-double'], ['td', 'Triple-double'], ['bonus_pt_40p', '40+ point game'], ['bonus_pt_50p', '50+ point game'],
]

const KEY = 'courtside.scoring'
const DEFAULT = { name: 'Sleeper default', weights: SLEEPER_DEFAULT }

export function useScoring() {
  const [state, setState] = useState(() => {
    try { return JSON.parse(localStorage.getItem(KEY)) || DEFAULT } catch { return DEFAULT }
  })
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(state)) }, [state])
  return [state, setState, () => setState(DEFAULT)]
}
