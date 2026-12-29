import { useSyncExternalStore } from 'react'
import type { AxiosInstance, InternalAxiosRequestConfig } from 'axios'
import { isAxiosError } from 'axios'
import { useDebugStore } from './debugStore'

/**
 * The activity log behind debug mode (#350): the latest API requests, warnings
 * and errors, in memory on this device. It always records, so a problem that
 * just happened can still be read after debug mode is turned on.
 *
 * While debug mode is on the log is also kept in sessionStorage (this tab only),
 * because an expired session reloads the page.
 *
 * It must never hold a secret, because people share it: no bodies, headers or
 * query values, and `scrub` removes tokens and email addresses from messages.
 * mobile/src/debug/log.ts is the same code for the phone app.
 */
export type LogKind = 'request' | 'info' | 'warning' | 'error'

export interface LogEntry {
  id: number
  at: Date
  kind: LogKind
  message: string
  /** The first lines of the stack, for errors. */
  detail?: string
  /** A failed request, a warning or an error. */
  problem: boolean
}

const MAX_ENTRIES = 200
const STORAGE_KEY = 'pitwall_debug_log'
let entries: LogEntry[] = restore()
let snapshot: LogEntry[] = entries
let nextId = (entries[entries.length - 1]?.id ?? 0) + 1
let flushPending = false
const listeners = new Set<() => void>()

function restore(): LogEntry[] {
  try {
    const saved = JSON.parse(sessionStorage.getItem(STORAGE_KEY) ?? '[]') as (Omit<LogEntry, 'at'> & { at: string })[]
    return saved.map(e => ({ ...e, at: new Date(e.at) }))
  } catch {
    return []
  }
}

/** Keeps the log for the next page load, or drops it when debug mode is off. */
export function saveLog() {
  try {
    if (useDebugStore.getState().enabled) sessionStorage.setItem(STORAGE_KEY, JSON.stringify(entries))
    else sessionStorage.removeItem(STORAGE_KEY)
  } catch {
    // Storage is full or blocked: the log still works until the page reloads.
  }
}

// Listeners hear about it on the next tick: React itself logs warnings while it
// renders, and must not be told to render again from inside that.
function changed() {
  if (flushPending) return
  flushPending = true
  setTimeout(() => {
    flushPending = false
    snapshot = entries
    listeners.forEach(l => l())
  }, 0)
}

export function record(kind: LogKind, message: string, options: { problem?: boolean; detail?: string } = {}): LogEntry | null {
  // Cut before scrubbing too: the patterns are slow on very long strings.
  const text = scrub(message.slice(0, 2000)).slice(0, 400)
  const at = new Date() // not Date.now(): on the test season that is the simulated time
  const last = entries[entries.length - 1]
  // One uncaught error arrives twice: from the global handler and from console.error.
  if (kind === 'error' && last?.kind === 'error' && last.message === text && at.getTime() - last.at.getTime() < 1000) return null
  const entry: LogEntry = {
    id: nextId++,
    at,
    kind,
    message: text,
    detail: options.detail ? scrub(options.detail.slice(0, 4000)).slice(0, 800) : undefined,
    problem: options.problem ?? (kind === 'warning' || kind === 'error'),
  }
  entries = [...entries.slice(1 - MAX_ENTRIES), entry]
  if (useDebugStore.getState().enabled) saveLog()
  changed()
  return entry
}

export function clearLog() {
  entries = []
  saveLog()
  changed()
}

/** What led up to a crash (#359): requests and connection changes. Messages stay here, they may hold anything. */
export function recentActivity(): LogEntry[] {
  return entries.filter(e => e.kind === 'request' || e.kind === 'info').slice(-20)
}

/** The entries, oldest first. */
export function useLog(): LogEntry[] {
  return useSyncExternalStore(
    listener => { listeners.add(listener); return () => { listeners.delete(listener) } },
    () => snapshot,
  )
}

/** Removes tokens, email addresses and query values. Ids (UUIDs) stay: they help to find a problem. */
export function scrub(text: string): string {
  return text
    .replace(/([?&#][\w.-]+=)[^&\s"')]+/g, '$1…')
    .replace(/\beyJ[\w-]+(?:\.[\w-]+)*/g, '[token]')
    .replace(/[^\s@"'<>()/=:,]+(?:@|%40)[^\s@"'<>()/:,]+\.[a-z]{2,}/gi, '[email]')
    .replace(/[\w:-]{40,}/g, '[token]')
}

/** `/leagues/<id>/members`: no server, no query, and no invite code or push token. */
export function safePath(url: string | undefined): string {
  const path = (url ?? '').replace(/^[a-z]+:\/\/[^/]+/i, '').replace(/[?#].*$/, '') || '/'
  return scrub(path.replace(/\/(invites|devices|join)\/[^/]+/g, '/$1/…'))
}

/** What console.warn and console.error were called with; objects are left out, they may hold anything. */
export function describe(args: unknown[]): { message: string; detail?: string } {
  let detail: string | undefined
  const message = args.map(arg => {
    if (arg instanceof Error) {
      detail ??= arg.stack?.split('\n').filter(line => !arg.message || !line.includes(arg.message)).slice(0, 6).join('\n')
      return `${arg.name}: ${arg.message}`
    }
    return typeof arg === 'object' && arg !== null ? '[object]' : String(arg)
  }).join(' ')
  return { message, detail }
}

/** Records every request of an axios instance: method, path, status and duration. */
export function recordRequests(client: AxiosInstance) {
  const started = new WeakMap<InternalAxiosRequestConfig, number>()
  const done = (config: InternalAxiosRequestConfig, result: string, problem: boolean) => {
    const start = started.get(config)
    const took = start === undefined ? '' : ` · ${Math.round(performance.now() - start)} ms`
    record('request', `${(config.method ?? 'get').toUpperCase()} ${safePath(config.url)} · ${result}${took}`, { problem })
  }
  client.interceptors.request.use(config => {
    started.set(config, performance.now())
    return config
  })
  client.interceptors.response.use(
    response => {
      done(response.config, String(response.status), false)
      return response
    },
    (error: unknown) => {
      if (isAxiosError(error) && error.config && error.code !== 'ERR_CANCELED') {
        done(error.config, error.response ? String(error.response.status) : error.code ?? 'no answer', true)
      }
      return Promise.reject(error)
    },
  )
}
