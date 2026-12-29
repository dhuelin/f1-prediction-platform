import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { sentryVitePlugin } from '@sentry/vite-plugin'
import path from 'path'
import { execSync } from 'child_process'
import { existsSync, readFileSync } from 'fs'

// Shown in the footer and in debug mode. When only web/ is there to
// build from (the Docker image), the version is "dev" and the commit empty.
function appVersion(): string {
  const file = path.resolve(__dirname, '../VERSION')
  return existsSync(file) ? readFileSync(file, 'utf8').trim() : 'dev'
}

function appCommit(): string {
  try {
    return execSync('git rev-parse --short HEAD', { cwd: __dirname, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim()
  } catch {
    return ''
  }
}

// Source maps go to Sentry, so crash reports show our code instead of the
// minified one (#359). Only in the production deploy, which has the token; a
// failed upload is a warning. deploy-web.yml deletes the maps before deploying.
const uploadSourceMaps = !!process.env.SENTRY_AUTH_TOKEN

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    uploadSourceMaps && sentryVitePlugin({
      org: 'moonwise-labs',
      project: 'pitwall-web',
      telemetry: false,
      release: { create: false, finalize: false, inject: false, setCommits: false },
      errorHandler: (error) => console.warn(`::warning::Source maps were not uploaded to Sentry: ${error.message}`),
    }),
  ],
  build: { sourcemap: uploadSourceMaps ? 'hidden' : false },
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
    __APP_COMMIT__: JSON.stringify(appCommit()),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
})
