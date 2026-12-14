import { createHash, timingSafeEqual } from 'node:crypto'

const WORKFLOW = 'projections.yml'
const COOLDOWN_MIN = 5

async function gh(path, init = {}) {
  const res = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPO}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      ...init.headers,
    },
  })
  if (!res.ok && res.status !== 204) throw new Error(`GitHub answered ${res.status}`)
  return res.status === 204 ? null : res.json()
}

const digest = (s) => createHash('sha256').update(s).digest()
const keyMatches = (given) => typeof given === 'string' && timingSafeEqual(digest(given), digest(process.env.REFRESH_KEY))

async function latestRun() {
  const data = await gh(`/actions/workflows/${WORKFLOW}/runs?per_page=1`)
  const run = data.workflow_runs[0]
  return run && { status: run.status, conclusion: run.conclusion, started_at: run.run_started_at || run.created_at, updated_at: run.updated_at, url: run.html_url }
}

export default async function handler(req, res) {
  if (!process.env.GITHUB_TOKEN || !process.env.GITHUB_REPO) {
    return res.status(503).json({ detail: 'Refresh isn’t set up: add GITHUB_TOKEN and GITHUB_REPO in Vercel.' })
  }
  if (!process.env.REFRESH_KEY) return res.status(503).json({ detail: 'Refresh is locked: add REFRESH_KEY in Vercel.' })
  if (!keyMatches(req.headers['x-refresh-key'])) return res.status(401).json({ detail: 'That refresh key didn’t work.' })
  try {
    const run = await latestRun()
    if (req.method === 'GET') return res.status(200).json({ run })
    if (req.method !== 'POST') return res.status(405).json({ detail: 'Use GET or POST.' })

    if (run && run.status !== 'completed') return res.status(200).json({ started: false, run, detail: 'A refresh is already running.' })
    const minutesAgo = run ? (Date.now() - Date.parse(run.updated_at)) / 60000 : Infinity
    if (minutesAgo < COOLDOWN_MIN) {
      return res.status(429).json({ detail: `Projections were updated ${Math.round(minutesAgo)} min ago. Try again in a few minutes.` })
    }
    await gh(`/actions/workflows/${WORKFLOW}/dispatches`, { method: 'POST', body: JSON.stringify({ ref: 'main' }) })
    return res.status(202).json({ started: true })
  } catch (err) {
    return res.status(502).json({ detail: `Couldn’t reach GitHub (${err.message}).` })
  }
}
