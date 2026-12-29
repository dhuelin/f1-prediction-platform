import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { usePageTitle } from '@/lib/usePageTitle'
import { useAuthStore } from '@/store/authStore'
import * as leaguesApi from '@/api/leagues'
import type { InvitePreview } from '@/api/types'
import { Button, LinkButton } from '@/components/ui/Button'
import { Toast } from '@/components/ui/Toast'
import { useToast } from '@/hooks/useToast'
import { EmptyState, ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { AuthShell } from '@/components/layout/AuthShell'
import { useT } from '@/i18n'
import { errorMessage, httpStatus } from '@/lib/errors'

/**
 * Landing page behind a shared invite link (/join/:key). Works logged out:
 * sign-up and sign-in come back here, and one tap then joins the league.
 */
export function JoinPage() {
  const t = useT()
  usePageTitle(t('invite.pageTitle'))
  const { key = '' } = useParams<{ key: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const { isAuthenticated } = useAuthStore()

  const [preview, setPreview] = useState<InvitePreview | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  /** The code was replaced or the league is gone: trying again won't help. */
  const [broken, setBroken] = useState(false)
  const [reload, setReload] = useState(0)
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)
  const autoJoined = useRef(false)

  useEffect(() => {
    let cancelled = false
    setPreview(null)
    setLoadError(null)
    setBroken(false)
    leaguesApi
      .previewInvite(key)
      .then((p) => {
        if (cancelled) return
        // Anything but JSON (e.g. a proxy serving HTML) is a broken link, not a league.
        if (typeof p?.leagueId !== 'string') setLoadError(t('invite.loadError'))
        else setPreview(p)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        if (httpStatus(err) === 404) setBroken(true)
        else setLoadError(errorMessage(err))
      })
    return () => { cancelled = true }
    // t is stable: one language.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, reload])

  async function join(p: InvitePreview) {
    setJoining(true)
    setJoinError(null)
    try {
      if (p.visibility === 'PRIVATE') await leaguesApi.joinByCode(key)
      else await leaguesApi.joinLeague(p.leagueId, null)
      navigate(`/leagues/${p.leagueId}`, { replace: true })
    } catch (err: unknown) {
      // Already a member: just take them to the league.
      if (httpStatus(err) === 409) {
        navigate(`/leagues/${p.leagueId}`, { replace: true })
        return
      }
      setJoinError(errorMessage(err, { 429: t('invite.tooMany') }))
      setJoining(false)
    }
  }

  // Coming back from sign-up or sign-in with this link: join straight away.
  const returning = (location.state as { joinAfterAuth?: boolean } | null)?.joinAfterAuth === true
  useEffect(() => {
    if (returning && isAuthenticated && preview && !autoJoined.current) {
      autoJoined.current = true
      // One-shot: a reload must not join again.
      navigate(location.pathname, { replace: true, state: null })
      void join(preview)
    }
    // join is stable enough for this one-shot effect
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returning, isAuthenticated, preview])

  // A new link starts fresh.
  useEffect(() => { autoJoined.current = false }, [key])

  const authState = { from: { pathname: location.pathname }, joinAfterAuth: true }

  return (
    <AuthShell title={t('invite.pageTitle')} subtitle={broken ? undefined : t('invite.tagline')}>
      {broken ? (
        <div role="alert">
          <EmptyState
            title={t('invite.brokenTitle')}
            description={t('invite.brokenBody')}
            action={<LinkButton to="/" variant="secondary">{t('invite.goHome')}</LinkButton>}
          />
        </div>
      ) : loadError ? (
        <ErrorState message={loadError} onRetry={() => setReload((n) => n + 1)} />
      ) : !preview ? (
        <SkeletonGroup label={t('invite.loading')}>
          <Skeleton className="h-8 w-2/3" />
          <Skeleton className="mt-2 h-4 w-1/3" />
          <Skeleton className="mt-6 h-12 w-full" />
        </SkeletonGroup>
      ) : (
        <>
          <h2 className="break-words text-3xl font-bold text-text-primary">{preview.name}</h2>
          <p className="mt-1 text-sm text-text-secondary">
            {t(preview.visibility === 'PRIVATE' ? 'invite.privateLeague' : 'invite.publicLeague', { count: preview.memberCount })}
          </p>
          <p className="mt-4 text-sm text-text-secondary">{t('invite.about')}</p>
          {joinError && (
            <p className="mt-4 rounded-xl border border-danger/40 bg-brand-tint px-4 py-3 text-sm text-danger" role="alert">
              {joinError}
            </p>
          )}
          {isAuthenticated ? (
            <Button size="lg" className="mt-6 w-full" loading={joining} onClick={() => void join(preview)}>
              {t('invite.join')}
            </Button>
          ) : (
            <>
              <LinkButton to="/register" state={authState} size="lg" className="mt-6 w-full">
                {t('invite.register')}
              </LinkButton>
              <p className="mt-5 text-center text-sm text-text-secondary">
                {t('register.haveAccount')}
                <Link to="/login" state={authState} className="ml-1 font-semibold text-brand underline underline-offset-2">
                  {t('login.submit')}
                </Link>
              </p>
            </>
          )}
          {preview.visibility === 'PRIVATE' && <CodeForTheApp code={key.toUpperCase()} />}
        </>
      )}
    </AuthShell>
  )
}

/**
 * For a friend who already has the phone app but opened the link in a browser:
 * the code to type there. Public leagues have none; the app lists them.
 */
function CodeForTheApp({ code }: { code: string }) {
  const t = useT()
  const { toast, show: showToast, dismiss: dismissToast } = useToast()

  async function copy() {
    try {
      await navigator.clipboard.writeText(code)
      showToast(t('invite.codeCopied'), 'success')
    } catch {
      showToast(t('invite.codeCopyFailed'), 'error')
    }
  }

  return (
    <section className="mt-8 border-t border-border pt-5">
      <p className="text-sm text-text-secondary">{t('invite.codeHint')}</p>
      <div className="mt-3 flex items-center justify-between gap-3">
        <span className="min-w-0 select-all break-all font-mono text-lg text-text-primary">{code}</span>
        <Button variant="secondary" onClick={() => void copy()}>
          {t('invite.copyCode')}
        </Button>
      </div>
      <Toast toast={toast} onDismiss={dismissToast} offsetClass="bottom-4" />
    </section>
  )
}

export default JoinPage
