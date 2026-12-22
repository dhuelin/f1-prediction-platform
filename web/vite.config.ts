import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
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

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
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
