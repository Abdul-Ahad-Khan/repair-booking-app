import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const api = 'http://localhost:5080'

export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      '/api': api,
      '/live': { target: api, ws: true },
    },
  },
  // The API serves the finished site from its own wwwroot folder.
  build: { outDir: '../api/wwwroot', emptyOutDir: true, chunkSizeWarningLimit: 900 },
  test: { environment: 'jsdom', globals: true, setupFiles: 'src/test/setup.ts', include: ['src/**/*.test.{ts,tsx}'] },
})
