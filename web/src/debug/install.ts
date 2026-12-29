import { startCrashReports } from './crash'
import { describe, record } from './log'

/**
 * Feeds warnings and errors into the debug-mode log. Imported first in
 * main.tsx, so it also sees what goes wrong while the app starts. Everything
 * still reaches the browser console.
 */
startCrashReports()

const { warn, error } = console
console.warn = (...args: unknown[]) => {
  const { message, detail } = describe(args)
  record('warning', message, { detail })
  warn(...args)
}
console.error = (...args: unknown[]) => {
  const { message, detail } = describe(args)
  record('error', message, { detail })
  error(...args)
}

window.addEventListener('error', (e) => {
  const { message, detail } = describe([e.error ?? e.message])
  record('error', message, { detail })
})
window.addEventListener('unhandledrejection', (e) => {
  const { message, detail } = describe([e.reason])
  record('error', `Unhandled promise: ${message}`, { detail })
})
