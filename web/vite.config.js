import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const hasData = existsSync('public/data/meta.json')
if (process.env.VERCEL_ENV === 'production' && !hasData) {
  throw new Error('No projection data. Production deploys come from the "Update projections" Action; run it instead of redeploying in Vercel.')
}
const production = process.env.VERCEL_PROJECT_PRODUCTION_URL
const dataUrl = !hasData && production ? `https://${production}/data` : '/data'

export default defineConfig({
  plugins: [react()],
  define: { __DATA_URL__: JSON.stringify(dataUrl) },
})
