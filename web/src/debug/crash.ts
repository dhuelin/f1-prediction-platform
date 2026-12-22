import {
  browserApiErrorsIntegration, captureException, dedupeIntegration, functionToStringIntegration,
  eventFiltersIntegration, globalHandlersIntegration, init, linkedErrorsIntegration, type ErrorEvent,
} from '@sentry/react'
import { isAxiosError } from 'axios'
import { recentActivity, safePath, scrub } from './log'

/**
 * Crash reports (#359): uncaught errors go to Sentry (EU region) with the app
 * version, the place in the code and the latest API requests. Nothing about the
 * player: `cleanEvent` keeps only the fields it knows. No usage tracking, replay
 * or tracing. Off without VITE_SENTRY_DSN: local work and the test site.
 * mobile/src/debug/crash.ts is the counterpart in the phone app.
 */
const DSN = import.meta.env.PROD ? import.meta.env.VITE_SENTRY_DSN : undefined
export const crashReportsOn = !!DSN

/** An error that repeats in a loop must not use up the monthly quota. */
const MAX_PER_PAGE_LOAD = 10
const KEPT_CONTEXTS = ['react', 'browser', 'os', 'device']
let sent = 0

const UUID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi
/** Unlike the debug log, a crash report also leaves out ids: they lead to a player. */
function anonymous(text: string): string {
  return scrub(text.slice(0, 2000)).replace(UUID, '[id]').slice(0, 500)
}

/** What may leave the browser. Everything not named here is dropped. */
export function cleanEvent(event: ErrorEvent): ErrorEvent {
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    environment: event.environment,
    sdk: event.sdk,
    debug_meta: event.debug_meta,
    message: event.message && anonymous(event.message),
    exception: event.exception && {
      values: event.exception.values?.map(e => ({
        type: e.type,
        value: e.value && anonymous(e.value),
        mechanism: e.mechanism && { ...e.mechanism, data: undefined },
        stacktrace: e.stacktrace && {
          frames: e.stacktrace.frames?.map(f => ({ ...f, filename: f.filename && scrub(f.filename), vars: undefined })),
        },
      })),
    },
    contexts: Object.fromEntries(Object.entries(event.contexts ?? {}).filter(([name]) => KEPT_CONTEXTS.includes(name))),
    tags: { page: anonymous(safePath(window.location.pathname)) },
    breadcrumbs: recentActivity().map(e => ({
      timestamp: e.at.getTime() / 1000,
      category: e.kind,
      level: e.problem ? 'error' : 'info',
      message: anonymous(e.message),
    })),
  }
}

/** Being offline is not a crash: a request that got no answer is not reported. */
function noAnswer(error: unknown): boolean {
  return isAxiosError(error) && !error.response
}

export function startCrashReports() {
  if (!DSN) return
  init({
    dsn: DSN,
    release: `pitwall-web@${__APP_VERSION__}${__APP_COMMIT__ && `+${__APP_COMMIT__}`}`,
    environment: 'production',
    // Named one by one, so an SDK update cannot start collecting more
    // (sessions, breadcrumbs of clicks, page addresses).
    defaultIntegrations: false,
    integrations: [
      globalHandlersIntegration(), browserApiErrorsIntegration(), linkedErrorsIntegration(),
      dedupeIntegration(), eventFiltersIntegration(), functionToStringIntegration(),
    ],
    dataCollection: { userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false },
    sendClientReports: false,
    beforeSend: (event, hint) => {
      if (noAnswer(hint.originalException) || sent >= MAX_PER_PAGE_LOAD) return null
      sent += 1
      return cleanEvent(event)
    },
  })
}

/** For errors that something else caught, so the browser never sees them. */
export function reportCrash(error: unknown) {
  if (crashReportsOn) captureException(error)
}
