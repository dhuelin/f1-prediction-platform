import * as SecureStore from 'expo-secure-store'
import { reportCrash, startCrashReports } from './crash'
import { describe, record, type LogEntry } from './log'

/**
 * Feeds warnings and errors into the debug-mode log. Imported first in index.ts,
 * so it also sees what goes wrong while the app starts. Everything still
 * reaches the handlers that were there before.
 */
const LAST_ERROR_KEY = 'debug_last_error'

export interface LastError { at: string; message: string; detail?: string }

function readLastError(): LastError | null {
  try {
    const saved = SecureStore.getItem(LAST_ERROR_KEY)
    return saved ? (JSON.parse(saved) as LastError) : null
  } catch {
    return null
  }
}

let previous: LastError | null = readLastError()

/** The last error of an earlier run of the app: what is left after a crash. */
export function lastErrorBeforeStart(): LastError | null {
  return previous
}

export function forgetLastError() {
  previous = null
  SecureStore.deleteItemAsync(LAST_ERROR_KEY).catch(() => { /* it is overwritten by the next error */ })
}

// Synchronous: after a fatal error the app is gone before a promise settles.
function keep(entry: LogEntry | null) {
  if (!entry) return
  const saved: LastError = { at: entry.at.toISOString(), message: entry.message, detail: entry.detail }
  try { SecureStore.setItem(LAST_ERROR_KEY, JSON.stringify(saved)) } catch { /* still in this run's log */ }
}

function recordError(args: unknown[]) {
  const { message, detail } = describe(args)
  keep(record('error', message, { detail }))
}

startCrashReports()

const { warn, error } = console
console.warn = (...args: unknown[]) => {
  const { message, detail } = describe(args)
  record('warning', message, { detail })
  warn(...args)
}
console.error = (...args: unknown[]) => {
  recordError(args)
  error(...args)
}

interface ErrorUtilsType {
  getGlobalHandler: () => (error: unknown, isFatal?: boolean) => void
  setGlobalHandler: (handler: (error: unknown, isFatal?: boolean) => void) => void
}
const errorUtils = (globalThis as { ErrorUtils?: ErrorUtilsType }).ErrorUtils
if (errorUtils) {
  const handle = errorUtils.getGlobalHandler()
  errorUtils.setGlobalHandler((e, isFatal) => {
    recordError([e])
    handle(e, isFatal)
  })
}

// Release builds drop unhandled promise rejections; development shows them itself.
interface Hermes {
  enablePromiseRejectionTracker?: (options: { allRejections: boolean; onUnhandled: (id: number, reason: unknown) => void }) => void
}
if (!__DEV__) {
  (globalThis as { HermesInternal?: Hermes }).HermesInternal?.enablePromiseRejectionTracker?.({
    allRejections: true,
    onUnhandled: (_id, reason) => {
      reportCrash(reason)
      const { message, detail } = describe([reason])
      record('error', `Unhandled promise: ${message}`, { detail })
    },
  })
}
