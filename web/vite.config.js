import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

const production = process.env.VERCEL_PROJECT_PRODUCTION_URL
const dataUrl = !existsSync('public/data/meta.json') && production ? `https://${production}/data` : '/data'

export default defineConfig({
  plugins: [react()],
  define: { __DATA_URL__: JSON.stringify(dataUrl) },
})
