import { useCallback, useEffect, useState } from 'react'
import { simApi, type SimState } from '@/api/sim'
import { syncClock } from '@/lib/clock'
import { formatDateTime } from '@/lib/dates'
import { httpStatus } from '@/lib/errors'
import { useSimStore } from '@/store/simStore'
import { Button } from '@/components/ui/Button'
import { useT, type MessageId } from '@/i18n'

const POLL_MS = 15_000
const AUTO_SECONDS = 60

const SESSION_LABEL: Record<string, MessageId> = {
  QUALIFYING: 'sim.session.qualifying',
  RACE: 'sim.session.race',
  SPRINT: 'sim.session.sprint',
  SPRINT_SHOOTOUT: 'sim.session.sprintShootout',
}

function whatLabel(what: string): MessageId {
  if (what === 'started') return 'sim.what.started'
  if (what === 'closed') return 'sim.what.closed'
  if (what === 'results') return 'sim.what.results'
  if (what === 'amended') return 'sim.what.amended'
  return 'sim.what.ruling'
}

/**
 * The season-simulation bar of the test site (VITE_SIM builds only): shows the
 * simulated clock and the next milestone, and lets a sim admin step the season
 * forward. Keeps the app's clock (lib/clock) in step with the server's, and
 * reloads the page's data whenever the clock jumps.
 */
export function SimBar() {
  const t = useT()
  const bump = useSimStore((s) => s.bump)
  const markReady = useSimStore((s) => s.markReady)
  const ready = useSimStore((s) => s.ready)
  const [state, setState] = useState<SimState | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MessageId | null>(null)

  const apply = useCallback((s: SimState, moved: boolean) => {
    // The server clock runs in real time between jumps; a gap of more than a
    // minute from ours means the season moved (a step, auto-advance or simctl).
    // The first sync is not a jump: the page waits for it (AppLayout) before rendering.
    const jumped = ready && Math.abs(new Date(s.now).getTime() - Date.now()) > 60_000
    syncClock(s.now)
    setState(s)
    markReady()
    if (moved || jumped) bump()
  }, [bump, markReady, ready])

  useEffect(() => {
    let cancelled = false
    const load = () =>
      simApi.state()
        .then((s) => { if (!cancelled) apply(s, false) })
        .catch(() => {
          if (cancelled) return
          setError('sim.unavailable')
          markReady()   // show the app on the real clock rather than nothing
        })
    void load()
    const id = setInterval(load, POLL_MS)
    return () => { cancelled = true; clearInterval(id) }
  }, [apply, markReady])

  async function run(action: () => Promise<SimState>) {
    setBusy(true)
    setError(null)
    try {
      apply(await action(), true)
    } catch (e) {
      setError(httpStatus(e) === 403 ? 'sim.notAdmin' : 'sim.failed')
    } finally {
      setBusy(false)
    }
  }

  const next = state?.next
  const auto = (state?.autoAdvanceSeconds ?? 0) > 0

  return (
    <div className="border-b border-warning/40 bg-surface-raised" role="region" aria-label={t('sim.label')}>
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 text-sm">
        <span className="rounded bg-warning px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-black">
          {t('sim.label')}
        </span>
        {state && (
          <span className="font-semibold text-text-primary">
            {t('sim.clock', { time: formatDateTime(Date.now()) })}
          </span>
        )}
        {state && (
          <span className="text-text-secondary">
            {next
              ? t('sim.next', {
                  race: next.raceName,
                  session: t(SESSION_LABEL[next.session] ?? 'sim.session.race'),
                  what: t(whatLabel(next.what)),
                  time: formatDateTime(next.at),
                })
              : t('sim.finished')}
          </span>
        )}
        {error && <span className="text-danger">{t(error)}</span>}
        {state && next && (
          <span className="ml-auto flex gap-2">
            <Button size="sm" variant="outline" loading={busy} disabled={busy} onClick={() => run(simApi.advance)}>
              {t('sim.step')}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => run(() => simApi.auto(auto ? 0 : AUTO_SECONDS))}
            >
              {auto ? t('sim.autoStop') : t('sim.autoStart', { seconds: AUTO_SECONDS })}
            </Button>
          </span>
        )}
      </div>
    </div>
  )
}

export default SimBar
