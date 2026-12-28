import { defineConfig } from '@playwright/test'

// The built web app at phone width, with a made-up API (#396).
// Build first: VITE_API_BASE_URL=http://api.test npm run build
export default defineConfig({
  testDir: 'e2e',
  timeout: 20_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: 'list',
  use: { baseURL: 'http://localhost:4173', viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true },
  webServer: { command: 'npx vite preview --port 4173 --strictPort', url: 'http://localhost:4173', reuseExistingServer: false },
})
