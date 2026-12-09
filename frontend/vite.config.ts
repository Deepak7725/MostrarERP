import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// The API runs on http://localhost:5080 in development (backend launchSettings.json).
// Calls to /api and /health are forwarded there, so the browser sees one origin.
const apiTarget = 'http://localhost:5080'

export default defineConfig({
  plugins: [react()],
  build: {
    // The 3D view (Three.js) is one lazy chunk of about 1 MB, loaded only where 3D is shown; other chunks stay far below.
    chunkSizeWarningLimit: 1100,
  },
  server: {
    port: 5173,
    strictPort: true,
    // changeOrigin off: the API sees the page's own host, so its Origin check (CSRF guard) and links match this address.
    proxy: {
      '/api': { target: apiTarget, changeOrigin: false },
      '/health': { target: apiTarget, changeOrigin: false },
    },
  },
})
