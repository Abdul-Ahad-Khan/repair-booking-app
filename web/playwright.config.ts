import { defineConfig } from '@playwright/test'

// Runs against the finished app: start it first, see the README.
export default defineConfig({
  testDir: 'e2e',
  timeout: 20_000,
  workers: 1, // the tests share one shop
  reporter: 'list',
  use: { baseURL: process.env.APP_URL ?? 'http://localhost:8080', actionTimeout: 5_000, viewport: { width: 1366, height: 900 } },
})
