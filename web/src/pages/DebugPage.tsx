import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button, LinkButton } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Toast } from '@/components/ui/Toast'
import { crashReportsOn, reportCrash } from '@/debug/crash'
import { useDebugStore } from '@/debug/debugStore'
import { clearLog, saveLog, useLog, type LogEntry } from '@/debug/log'
import { useToast } from '@/hooks/useToast'
import { LOCALE, useT } from '@/i18n'
import { usePageTitle } from '@/lib/usePageTitle'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/store/authStore'

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:8080'
const CHECK_TIMEOUT_MS = 10_000
const clock = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
const dateTime = new Intl.DateTimeFormat(LOCALE, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

type Check = { state: 'checking' } | { state: 'ok' | 'failed'; detail: string }

/** Is the API there, and how fast does it answer? The endpoint needs no sign-in. */
async function checkServer(): Promise<Check> {
  const start = performance.now()
  try {
    const response = await fetch(`${API_BASE}/actuator/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(CHECK_TIMEOUT_MS),
    })
    const took = `${Math.round(performance.now() - start)} ms`
    return { state: response.ok ? 'ok' : 'failed', detail: `HTTP ${response.status}, ${took}` }
  } catch (e) {
    return { state: 'failed', detail: e instanceof Error ? e.message : String(e) }
  }
}

function Rows({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="divide-y divide-border">
      {rows.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-4 py-2.5 text-sm">
          <dt className="shrink-0 text-text-secondary">{label}</dt>
          <dd className="min-w-0 text-right text-text-primary [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * Debug mode (#350): what this build is, which server it talks to and what
 * happened lately, to read here or to copy as text. Outside the app layout and
 * reachable signed out, so it still opens when the rest does not.
 */
export function DebugPage() {
  const t = useT()
  usePageTitle(t('debug.title'))
  const navigate = useNavigate()
  const log = useLog()
  const { enabled, setEnabled } = useDebugStore()
  const user = useAuthStore((s) => s.user)
  const { toast, show: showToast, dismiss: dismissToast } = useToast()
  const [problemsOnly, setProblemsOnly] = useState(false)
  const [check, setCheck] = useState<Check>({ state: 'checking' })
  const [manualCopy, setManualCopy] = useState<string | null>(null)

  // Opening the page by its address turns debug mode on too.
  useEffect(() => { setEnabled(true) }, [setEnabled])
  useEffect(() => { if (enabled) saveLog() }, [enabled])

  const runCheck = useCallback(() => {
    setCheck({ state: 'checking' })
    void checkServer().then(setCheck)
  }, [])
  useEffect(runCheck, [runCheck])

  const checkText =
    check.state === 'checking' ? t('debug.checking')
      : check.state === 'ok' ? t('debug.reachable', { detail: check.detail })
        : t('debug.unreachable', { detail: check.detail })

  const appRows: [string, string][] = [
    [t('debug.version'), __APP_VERSION__],
    [t('debug.commit'), __APP_COMMIT__ || t('debug.localBuild')],
    [t('debug.browser'), navigator.userAgent],
    [t('debug.account'), user?.id ?? t('debug.signedOut')],
    [t('debug.crashReports'), t(crashReportsOn ? 'debug.crashReportsOn' : 'debug.crashReportsOff')],
  ]
  const serverRows: [string, string][] = [[t('debug.address'), API_BASE]]

  const shown = (problemsOnly ? log.filter((e) => e.problem) : log).slice().reverse()
  const line = (e: LogEntry) => `${clock.format(e.at)} ${e.message}`

  async function copy() {
    const rows = (list: [string, string][]) => list.map(([label, value]) => `${label}: ${value}`)
    const report = [
      `Pitwall Guru · ${t('debug.title')} · ${dateTime.format(new Date())}`,
      ...rows(appRows),
      ...rows(serverRows),
      ...rows([[t('debug.connection'), checkText]]),
      '',
      t('debug.activity'),
      ...log.slice().reverse().flatMap((e) => (e.detail ? [line(e), e.detail] : [line(e)])),
    ].join('\n')
    try {
      await navigator.clipboard.writeText(report)
      setManualCopy(null)
      showToast(t('debug.copied'), 'success')
    } catch {
      setManualCopy(report)
    }
  }

  function sendTestCrash() {
    reportCrash(new Error('Test crash report from debug mode'))
    showToast(t('debug.crashTestSent'), 'success')
  }

  function turnOff() {
    setEnabled(false)
    saveLog()
    navigate('/', { replace: true })
  }

  const heading = 'mb-3 font-display text-sm font-semibold uppercase tracking-wider text-text-muted'

  return (
    <div className="mx-auto min-h-dvh max-w-2xl space-y-6 bg-bg px-4 py-8">
      <div className="space-y-4">
        <h1 className="text-2xl font-bold text-text-primary">{t('debug.title')}</h1>
        <p className="text-sm text-text-secondary">{t('debug.intro')}</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => void copy()}>{t('debug.copy')}</Button>
          <LinkButton to="/" variant="outline">{t('debug.back')}</LinkButton>
        </div>
        {manualCopy !== null && (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-danger">{t('debug.copyFailed')}</p>
            <textarea
              readOnly
              value={manualCopy}
              aria-label={t('debug.copy')}
              onFocus={(e) => e.target.select()}
              className="h-40 w-full rounded-md border border-border-strong bg-surface p-3 font-mono text-[13px] text-text-primary"
            />
          </div>
        )}
      </div>

      <section aria-labelledby="debug-app">
        <h2 id="debug-app" className={heading}>{t('debug.app')}</h2>
        <Card bodyClassName="py-1.5"><Rows rows={appRows} /></Card>
      </section>

      <section aria-labelledby="debug-server">
        <h2 id="debug-server" className={heading}>{t('debug.server')}</h2>
        <Card bodyClassName="py-1.5">
          <Rows rows={serverRows} />
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border py-2.5 text-sm">
            <span className="text-text-secondary">{t('debug.connection')}</span>
            <span
              role="status"
              className={cn('ml-auto', check.state === 'ok' ? 'text-success' : check.state === 'failed' ? 'text-danger' : 'text-text-muted')}
            >
              {checkText}
            </span>
            <Button size="sm" variant="secondary" disabled={check.state === 'checking'} onClick={runCheck}>{t('debug.check')}</Button>
          </div>
        </Card>
      </section>

      <section aria-labelledby="debug-activity">
        <div className="mb-3 flex items-center justify-between gap-4">
          <h2 id="debug-activity" className={cn(heading, 'mb-0')}>{t('debug.activity')}</h2>
          <div role="group" aria-labelledby="debug-activity" className="flex rounded-lg bg-surface-3 p-0.5">
            {([false, true] as const).map((problems) => (
              <button
                key={String(problems)}
                type="button"
                aria-pressed={problemsOnly === problems}
                onClick={() => setProblemsOnly(problems)}
                className={cn(
                  'min-h-10 rounded-md px-4 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill',
                  problemsOnly === problems ? 'bg-surface text-text-primary' : 'text-text-secondary hover:text-text-primary',
                )}
              >
                {t(problems ? 'debug.problems' : 'debug.all')}
              </button>
            ))}
          </div>
        </div>
        <Card noPadding>
          {shown.length === 0 ? (
            <p className="px-5 py-6 text-center text-sm text-text-muted">{t(problemsOnly ? 'debug.noProblems' : 'debug.noActivity')}</p>
          ) : (
            <ol className="divide-y divide-border font-mono text-[13px] leading-5">
              {shown.map((e) => (
                <li key={e.id} className="px-5 py-2 [overflow-wrap:anywhere]">
                  <p className={e.kind === 'warning' ? 'text-warning' : e.problem ? 'text-danger' : 'text-text-primary'}>{line(e)}</p>
                  {e.detail && <pre className="whitespace-pre-wrap text-text-muted">{e.detail}</pre>}
                </li>
              ))}
            </ol>
          )}
        </Card>
      </section>

      <div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={clearLog} disabled={log.length === 0}>{t('debug.clear')}</Button>
        {crashReportsOn && <Button variant="outline" onClick={sendTestCrash}>{t('debug.crashTest')}</Button>}
        <Button variant="outline" onClick={turnOff}>{t('debug.turnOff')}</Button>
      </div>

      <Toast toast={toast} onDismiss={dismissToast} />
    </div>
  )
}

export default DebugPage
