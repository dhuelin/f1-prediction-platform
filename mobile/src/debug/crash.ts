import { captureException, init, reactNativeErrorHandlersIntegration, type ErrorEvent } from '@sentry/react-native'
import { isAxiosError } from 'axios'
import { apiBaseUrl, savedServerIsTest, TEST_SERVER } from '@/lib/server'
import { recentActivity, scrub } from './log'

/**
 * Crash reports (#359): uncaught errors and native crashes go to Sentry (EU
 * region) with the app version, the place in the code, the phone model and the
 * latest API requests. Nothing about the player: `cleanEvent` keeps only the
 * fields it knows, plus Sentry's random id of this installation, which counts
 * how many phones a crash affects. Native crashes are sent by Sentry's native
 * code, which `cleanEvent` never sees; its breadcrumbs are off for that reason.
 * No usage tracking, replay or tracing. Off without EXPO_PUBLIC_SENTRY_DSN and
 * in development. web/src/debug/crash.ts is the counterpart on the web.
 */
const DSN = __DEV__ ? undefined : process.env.EXPO_PUBLIC_SENTRY_DSN
let started = false

/** False on the test season: it runs on a simulated clock and breaks on purpose. */
export function crashReportsOn(): boolean {
  return started && apiBaseUrl() !== TEST_SERVER
}

/** An error that repeats in a loop must not use up the monthly quota. */
const MAX_PER_RUN = 10
const KEPT_CONTEXTS = ['react', 'os', 'device', 'app', 'react_native_context']
/** Integrations that watch what the player does, or that add request and page data. */
const DROPPED_INTEGRATIONS = ['Breadcrumbs', 'HttpContext', 'HttpClient', 'ReactNativeErrorHandlers']
let sent = 0

const UUID = /[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gi
/** Unlike the debug log, a crash report also leaves out ids: they lead to a player. */
function anonymous(text: string): string {
  return scrub(text.slice(0, 2000)).replace(UUID, '[id]').slice(0, 500)
}

/** What may leave the phone. Everything not named here is dropped. */
export function cleanEvent(event: ErrorEvent): ErrorEvent {
  const contexts = Object.fromEntries(Object.entries(event.contexts ?? {}).filter(([name]) => KEPT_CONTEXTS.includes(name)))
  // The phone's own name often holds the owner's; the ids and the hash identify the phone.
  if (contexts.device) contexts.device = { ...contexts.device, name: undefined, id: undefined, locale: undefined }
  if (contexts.app) contexts.app = { ...contexts.app, device_app_hash: undefined }
  return {
    type: undefined,
    event_id: event.event_id,
    timestamp: event.timestamp,
    platform: event.platform,
    level: event.level,
    release: event.release,
    dist: event.dist,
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
    user: event.user?.id ? { id: event.user.id } : undefined,
    contexts,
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

/** Again after leaving the test season, where the app does not start them. */
export function startCrashReports() {
  if (!DSN || started || savedServerIsTest()) return
  started = true
  init({
    dsn: DSN,
    environment: 'production',
    sendDefaultPii: false,
    integrations: defaults => [
      ...defaults.filter(i => !DROPPED_INTEGRATIONS.includes(i.name)),
      // Unhandled promises are reported by install.ts, which has the only tracker Hermes allows.
      reactNativeErrorHandlersIntegration({ onunhandledrejection: false }),
    ],
    // Crashes only: no app starts, requests, screens or battery and network changes.
    enableAutoSessionTracking: false,
    enableAutoPerformanceTracing: false,
    enableCaptureFailedRequests: false,
    enableAppHangTracking: false,
    enableAutoBreadcrumbTracking: false,
    enableNetworkBreadcrumbs: false,
    enableNetworkEventBreadcrumbs: false,
    enableActivityLifecycleBreadcrumbs: false,
    enableAppLifecycleBreadcrumbs: false,
    enableSystemEventBreadcrumbs: false,
    enableAppComponentBreadcrumbs: false,
    sendClientReports: false,
    beforeSend: (event, hint) => {
      if (!crashReportsOn() || noAnswer(hint.originalException) || sent >= MAX_PER_RUN) return null
      sent += 1
      return cleanEvent(event)
    },
  })
}

/** For errors that never reach the global handler. */
export function reportCrash(error: unknown) {
  if (crashReportsOn()) captureException(error)
}
