import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// /api is proxied to the Python server in dev, so no URL is hard-coded.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': process.env.API_PROXY_TARGET || 'http://127.0.0.1:8000' } },
})
