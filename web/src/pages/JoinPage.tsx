import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { usePageTitle } from '@/lib/usePageTitle'
import { useAuthStore } from '@/store/authStore'
import * as leaguesApi from '@/api/leagues'
import type { InvitePreview } from '@/api/types'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { ThemeToggle } from '@/components/ui/ThemeToggle'
import { ErrorState, Skeleton, SkeletonGroup } from '@/components/ui/StateMessage'
import { Disclaimer } from '@/components/layout/Disclaimer'
import { errorMessage, httpStatus } from '@/lib/errors'

/**
 * Landing page behind a shared invite link (/join/:key). Works logged out:
 * sign-up and sign-in come back here, and one tap then joins the league.
 */
export function JoinPage() {
  usePageTitle('Join league')
  const { key = '' } = useParams<{ key: string }>()
  const navigate = useNavigate()
  const location = useLocation()
  const { isAuthenticated } = useAuthStore()

  const [preview, setPreview] = useState<InvitePreview | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)
  const [joining, setJoining] = useState(false)
  const [joinError, setJoinError] = useState<string | null>(null)
  const autoJoined = useRef(false)

  useEffect(() => {
    let cancelled = false
    setPreview(null)
    setLoadError(null)
    leaguesApi
      .previewInvite(key)
      .then((p) => {
        if (cancelled) return
        // Anything but JSON (e.g. a proxy serving HTML) is a broken link, not a league.
        if (typeof p?.leagueId !== 'string') setLoadError('We couldn’t load this invite. Please try again later.')
        else setPreview(p)
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setLoadError(
          httpStatus(err) === 404
            ? 'This invite link doesn’t work any more. Ask your friend for a new one.'
            : errorMessage(err),
        )
      })
    return () => { cancelled = true }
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
      setJoinError(errorMessage(err, { 429: 'Too many attempts. Wait a few seconds and try again.' }))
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
    <div className="relative flex min-h-screen items-center justify-center bg-bg px-4 py-8">
      <div className="absolute right-4 top-4">
        <ThemeToggle />
      </div>
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <h1 className="text-3xl font-bold tracking-tight text-text-primary">
            Pitwall <span className="text-f1-red">Guru</span>
          </h1>
          <p className="mt-2 text-text-secondary">You’re invited to a prediction league</p>
        </div>

        <Card>
          {loadError ? (
            <ErrorState message={loadError} onRetry={() => setReload((n) => n + 1)} />
          ) : !preview ? (
            <SkeletonGroup label="Loading invite…">
              <Skeleton className="h-7 w-2/3" />
              <Skeleton className="mt-2 h-4 w-1/3" />
              <Skeleton className="mt-6 h-10 w-full" />
            </SkeletonGroup>
          ) : (
            <div className="space-y-5">
              <div>
                <h2 className="text-2xl font-bold text-text-primary">{preview.name}</h2>
                <p className="mt-1 text-sm text-text-secondary">
                  {preview.memberCount} member{preview.memberCount !== 1 ? 's' : ''}
                  {preview.visibility === 'PRIVATE' ? ' · Private league' : ' · Public league'}
                </p>
              </div>
              <p className="text-sm text-text-secondary">
                Predict the top finishers of every race weekend and see how you stack up against
                your friends.
              </p>
              {joinError && (
                <p className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-700 dark:text-red-400" role="alert">
                  {joinError}
                </p>
              )}
              {isAuthenticated ? (
                <Button className="w-full" loading={joining} onClick={() => void join(preview)}>
                  Join {preview.name}
                </Button>
              ) : (
                <div className="space-y-3">
                  <Button className="w-full" onClick={() => navigate('/register', { state: authState })}>
                    Create an account to join
                  </Button>
                  <p className="text-center text-sm text-text-secondary">
                    Already have an account?{' '}
                    <Link to="/login" state={authState} className="text-f1-red hover:underline">
                      Sign in
                    </Link>
                  </p>
                </div>
              )}
            </div>
          )}
        </Card>

        <Disclaimer className="mt-8 text-center" />
      </div>
    </div>
  )
}

export default JoinPage
