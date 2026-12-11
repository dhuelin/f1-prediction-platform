import { inviteUrl, shareInvite } from '@/lib/invite'
import { prepareShareFile, raceLabel, shareFile, shareFileName, standingsRows } from '@/lib/shareImage'
import * as f1Api from '@/api/f1data'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { Badge } from '@/components/ui/Badge'
import { Avatar } from '@/components/ui/Avatar'
import { Modal } from '@/components/ui/Modal'
import { Loader } from '@/components/ui/Loader'
import { EmptyState, ErrorState } from '@/components/ui/StateMessage'
import { errorMessage } from '@/lib/errors'
import { useAuthStore } from '@/store/authStore'
import * as leaguesApi from '@/api/leagues'
import type { League, LeagueMember, LeagueScoringConfig, Standing } from '@/api/types'
import { cn } from '@/lib/utils'
import { HowPointsWork } from '@/components/HowPointsWork'
import { LeaguePicksPanel } from '@/components/LeaguePicksPanel'

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
const tabId = (tab: string) => `league-tab-${tab.toLowerCase()}`

/** WAI-ARIA tabs: arrow keys move between tabs, only the active one is in the tab order (#182). */
function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: string[]
  active: string
  onChange: (tab: string) => void
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  function onKeyDown(e: KeyboardEvent, i: number) {
    const next =
      e.key === 'ArrowRight' ? (i + 1) % tabs.length
        : e.key === 'ArrowLeft' ? (i - 1 + tabs.length) % tabs.length
          : e.key === 'Home' ? 0
            : e.key === 'End' ? tabs.length - 1
              : null
    if (next === null) return
    e.preventDefault()
    onChange(tabs[next])
    refs.current[next]?.focus()
  }
  return (
    <div role="tablist" aria-label="League sections" className="flex gap-1 rounded-lg border border-border bg-surface p-1 w-fit">
      {tabs.map((tab, i) => (
        <button
          key={tab}
          ref={(el) => { refs.current[i] = el }}
          type="button"
          role="tab"
          id={tabId(tab)}
          aria-selected={active === tab}
          aria-controls="league-tabpanel"
          tabIndex={active === tab ? 0 : -1}
          onClick={() => onChange(tab)}
          onKeyDown={(e) => onKeyDown(e, i)}
          className={cn(
            'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
            active === tab
              ? 'bg-brand-fill text-white'
              : 'text-text-secondary hover:text-text-primary hover:bg-surface-raised',
          )}
        >
          {tab}
        </button>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Standings row
// ---------------------------------------------------------------------------
function StandingRow({
  standing,
  username,
  isCurrentUser,
}: {
  standing: Standing
  /** Joined in from GET /leagues/{id}/members — standings carry only user ids. */
  username: string
  isCurrentUser: boolean
}) {
  const rankBadge =
    standing.rank === 1
      ? 'text-warning'
      : standing.rank === 2
      ? 'text-text-secondary'
      : standing.rank === 3
      ? 'text-bronze'
      : 'text-text-muted'

  return (
    <div
      className={cn(
        'flex items-center gap-3 rounded-md px-3 py-2.5 transition-colors',
        isCurrentUser ? 'bg-brand-fill/10 border border-brand-fill/20' : 'hover:bg-surface-raised',
      )}
    >
      <span className={cn('w-6 text-right text-sm font-bold', rankBadge)}>
        {standing.rank}
      </span>
      <Avatar name={username} size="sm" />
      <span className={cn('flex-1 text-sm font-medium', isCurrentUser ? 'text-brand' : 'text-text-primary')}>
        {username}
        {isCurrentUser && (
          <span className="ml-1.5 text-xs text-text-muted">(you)</span>
        )}
      </span>
      <span className="text-right">
        <span className="block text-sm font-semibold text-text-primary tabular-nums">
          {standing.totalPoints}
        </span>
        {standing.seasonPoints > 0 && (
          <span className="block text-xs text-text-muted tabular-nums">
            incl. {standing.seasonPoints} pts from season picks
          </span>
        )}
      </span>
      <span className="w-14 text-right text-xs text-text-muted">pts</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// LeagueDetailPage
// ---------------------------------------------------------------------------
export function LeagueDetailPage() {
  const { leagueId } = useParams<{ leagueId: string }>()
  const navigate = useNavigate()
  const { user } = useAuthStore()

  const [league, setLeague] = useState<League | null>(null)
  const [standings, setStandings] = useState<Standing[] | null>(null)
  const [members, setMembers] = useState<LeagueMember[] | null>(null)
  const [config, setConfig] = useState<LeagueScoringConfig | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [standingsError, setStandingsError] = useState(false)
  const [membersError, setMembersError] = useState(false)
  const [actionError, setActionError] = useState<string | null>(null)
  const [reload, setReload] = useState(0)

  // Leave / remove member
  const [confirmLeaveOpen, setConfirmLeaveOpen] = useState(false)
  const [confirmRemoveUserId, setConfirmRemoveUserId] = useState<string | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [removingId, setRemovingId] = useState<string | null>(null)
  const [confirmTransferUserId, setConfirmTransferUserId] = useState<string | null>(null)
  const [shareNote, setShareNote] = useState<string | null>(null)
  const [transferring, setTransferring] = useState(false)
  const [sharingStandings, setSharingStandings] = useState(false)
  const [lastRace, setLastRace] = useState<string | null>(null)
  const standingsFile = useRef<Promise<File> | null>(null)
  const [standingsNote, setStandingsNote] = useState<string | null>(null)

  // The tab lives in the URL (?tab=members), so it survives a reload and can be linked.
  const [searchParams, setSearchParams] = useSearchParams()
  const [rulesOpen, setRulesOpen] = useState(false)

  // Standings carry user ids only; names come from the members endpoint.
  const usernameById = new Map((members ?? []).map((m) => [m.userId, m.username]))
  const usernameFor = (userId: string) =>
    usernameById.get(userId) ?? `User ${userId.slice(0, 8)}`

  const isAdmin = user?.id === league?.adminUserId
  usePageTitle(league?.name ?? 'League')

  // Picks are for members only; a public league's page is open to anyone.
  const isMember = !!user && (members ?? []).some((m) => m.userId === user.id)
  const availableTabs = ['Standings', ...(isMember ? ['Picks'] : []), ...(isAdmin ? ['Settings', 'Members'] : [])]
  const activeTab = availableTabs.find((t) => t.toLowerCase() === searchParams.get('tab')?.toLowerCase()) ?? 'Standings'
  const tabIs = (name: string) => activeTab === name
  const setActiveTab = (name: string) =>
    setSearchParams(name === 'Standings' ? {} : { tab: name.toLowerCase() }, { replace: true })

  useEffect(() => {
    if (!leagueId) return
    let cancelled = false

    async function load() {
      if (!leagueId) return
      setLoading(true)
      setError(null)
      setActionError(null)
      // Members supply the usernames that standings omit; config is a separate
      // endpoint rather than a field on the league. Never fall back to invented data.
      const [leagueData, standingsData, membersData, configData] = await Promise.allSettled([
        leaguesApi.getLeague(leagueId),
        leaguesApi.getStandings(leagueId),
        leaguesApi.getMembers(leagueId),
        leaguesApi.getConfig(leagueId),
      ])

      if (cancelled) return

      if (leagueData.status === 'fulfilled') {
        setLeague(leagueData.value)
      } else {
        setLeague(null)
        setError(errorMessage(leagueData.reason, { 404: 'This league doesn’t exist or was deleted.', 403: 'This is a private league, and you’re not a member.' }))
      }
      setStandings(standingsData.status === 'fulfilled' ? standingsData.value : null)
      setStandingsError(standingsData.status === 'rejected')
      setMembers(membersData.status === 'fulfilled' ? membersData.value : null)
      setMembersError(membersData.status === 'rejected')
      setConfig(configData.status === 'fulfilled' ? configData.value : null)
      setLoading(false)
    }

    void load()
    return () => { cancelled = true }
  }, [leagueId, reload])

  async function handleLeave() {
    if (!leagueId || !user) return
    setLeaving(true)
    try {
      setActionError(null)
      await leaguesApi.leaveLeague(leagueId)
      navigate('/leagues', { replace: true })
      return
    } catch (err: unknown) {
      setActionError(
        `Couldn’t leave the league: ${errorMessage(err, {
          409: 'you’re the admin. Make another member admin in the Members tab first.',
        })}`,
      )
      // A 409 means the roster changed since the page loaded.
      setReload((n) => n + 1)
    }
    setLeaving(false)
    setConfirmLeaveOpen(false)
  }

  // "after <race>" on the standings image: the latest finished race, if the calendar loads.
  useEffect(() => {
    let cancelled = false
    f1Api
      .getCalendar()
      .then((calendar) => {
        const last = calendar.races
          .filter((r) => r.status === 'finished')
          .sort((a, b) => b.raceDateTime.localeCompare(a.raceDateTime))[0]
        if (!cancelled && last) setLastRace(raceLabel(last.name))
      })
      .catch(() => {
        // The image works without the race name.
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Draw the image ahead of the click, so the share sheet still counts as the user's action.
  useEffect(() => {
    if (!league || !standings || standings.length === 0) {
      standingsFile.current = null
      return
    }
    const nameById = new Map((members ?? []).map((m) => [m.userId, m.username]))
    standingsFile.current = prepareShareFile(
      {
        eyebrow: league.name,
        title: lastRace ? `Standings after ${lastRace}` : 'Standings',
        rows: standingsRows(standings, (id) => nameById.get(id) ?? `User ${id.slice(0, 8)}`, user?.id),
      },
      shareFileName(league.name),
    )
    standingsFile.current.catch(() => {
      // Reported when the user clicks Share.
    })
  }, [league, standings, members, user?.id, lastRace])

  async function handleShareStandings() {
    if (!league || !standingsFile.current) return
    setSharingStandings(true)
    setStandingsNote(null)
    try {
      const file = await standingsFile.current
      const result = await shareFile(file, `${league.name} standings`, `${league.name} standings on Pitwall Guru`)
      if (result === 'downloaded') setStandingsNote('Image saved. Share it from your downloads.')
    } catch {
      setStandingsNote('Couldn’t create the image. Try again.')
    } finally {
      setSharingStandings(false)
    }
  }

  async function handleShare() {
    if (!league) return
    const url = inviteUrl(league)
    if (!url) return
    try {
      const result = await shareInvite(url, league.name)
      if (result === 'copied') setShareNote('Invite link copied')
    } catch {
      setShareNote(`Copy this link: ${url}`)
    }
  }

  async function handleTransferAdmin(newAdminId: string) {
    if (!leagueId) return
    setTransferring(true)
    setActionError(null)
    try {
      await leaguesApi.transferAdmin(leagueId, newAdminId)
      setActiveTab('Standings')
      setReload((n) => n + 1)
    } catch (err: unknown) {
      setActionError(`Couldn’t make them admin: ${errorMessage(err)}`)
    } finally {
      setTransferring(false)
      setConfirmTransferUserId(null)
    }
  }

  async function handleRemoveMember(userId: string) {
    if (!leagueId) return
    setRemovingId(userId)
    setActionError(null)
    try {
      await leaguesApi.removeMember(leagueId, userId)
      // The server re-ranks the standings, so reload rather than patch locally.
      setReload((n) => n + 1)
    } catch (err: unknown) {
      setActionError(`Couldn’t remove the member. ${errorMessage(err, { 422: 'Transfer admin rights before removing yourself.' })}`)
    } finally {
      setRemovingId(null)
      setConfirmRemoveUserId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-96 items-center justify-center">
        <Loader size="lg" label="Loading league…" />
      </div>
    )
  }

  if (error || !league) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <Card>
          <ErrorState
            message={error ?? 'This league doesn’t exist or was deleted.'}
            onRetry={() => setReload((n) => n + 1)}
          />
        </Card>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {/* Header */}
      <div className="mb-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h1 className="text-2xl font-bold text-text-primary">{league.name}</h1>
              <Badge variant="default">{league.visibility}</Badge>
              {league.founding && <Badge variant="primary">Founding league</Badge>}
            </div>
            <p className="text-sm text-text-muted">
              {league.memberCount} member{league.memberCount !== 1 ? 's' : ''}
              {config && ` · Top ${config.predictionDepth}`}
              {config && (
                <>
                  {' · '}
                  <button type="button" onClick={() => setRulesOpen(true)}
                    className="text-brand underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill rounded">
                    How points work
                  </button>
                </>
              )}
            </p>
            {league.inviteCode && (
              <p className="mt-1 text-xs text-text-muted">
                Invite code:{' '}
                <span className="font-mono text-text-primary">{league.inviteCode}</span>
              </p>
            )}
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="flex gap-2">
              {inviteUrl(league) && (
                <Button size="sm" onClick={() => void handleShare()}>
                  Share invite
                </Button>
              )}
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmLeaveOpen(true)}
              >
                Leave League
              </Button>
            </div>
            <p className="text-xs text-text-secondary" role="status" aria-live="polite">
              {shareNote}
            </p>
          </div>
        </div>
      </div>

      {actionError && (
        <div role="alert" className="mb-4 rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-danger">
          {actionError}
        </div>
      )}

      {/* Tabs */}
      <div className="mb-5">
        <Tabs tabs={availableTabs} active={activeTab} onChange={setActiveTab} />
      </div>

      <div role="tabpanel" id="league-tabpanel" aria-labelledby={tabId(activeTab)} tabIndex={0} className="focus-visible:outline-none">
      {/* Tab: Standings */}
      {tabIs('Standings') && (
        <Card
          header={
            <div className="flex items-center justify-between">
              <span className="font-semibold text-text-primary">Standings</span>
              {standings && standings.length > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-xs text-text-muted">
                    {standings.length} ranked
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={sharingStandings}
                    onClick={() => void handleShareStandings()}
                  >
                    Share standings
                  </Button>
                </div>
              )}
            </div>
          }
          noPadding
        >
          <div className="p-3 space-y-1">
            <p
              className={cn('px-3 text-xs text-text-secondary', standingsNote && 'pb-2')}
              role="status"
              aria-live="polite"
            >
              {standingsNote}
            </p>
            {standingsError ? (
              <ErrorState message="Couldn’t load the standings." onRetry={() => setReload((n) => n + 1)} />
            ) : !standings || standings.length === 0 ? (
              <EmptyState
                title="No standings yet"
                description="The standings fill in after the first race is scored."
              />
            ) : (
              standings.map((standing) => (
                <StandingRow
                  key={standing.userId}
                  standing={standing}
                  username={usernameFor(standing.userId)}
                  isCurrentUser={standing.userId === user?.id}
                />
              ))
            )}
          </div>
        </Card>
      )}

      {/* Tab: Picks (#215) */}
      {tabIs('Picks') && leagueId && (
        <Card>
          <LeaguePicksPanel leagueId={leagueId} currentUserId={user?.id} />
        </Card>
      )}

      {/* Tab: Settings (admin only) */}
      {tabIs('Settings') && isAdmin && (
        <Card header={<span className="font-semibold text-text-primary">Scoring Config</span>}>
          {!config ? (
            <ErrorState message="Couldn’t load the scoring rules." onRetry={() => setReload((n) => n + 1)} />
          ) : (
            <dl className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {[
                { label: 'Prediction Depth', value: config.predictionDepth },
                { label: 'Exact Position', value: `${config.exactPositionPoints} pts` },
                { label: 'Within Range', value: `${config.inRangePoints} pts` },
                { label: 'Bet Multiplier', value: `${config.betMultiplier}x` },
                { label: 'Sprint Scoring', value: config.sprintScoringEnabled ? 'Enabled' : 'Disabled' },
                {
                  label: 'Season Picks',
                  value: config.seasonPicksEnabled ? `${config.seasonPickPoints} pts a pick` : 'Disabled',
                },
                {
                  label: 'Max Stake / Bet',
                  value: config.maxStakePerBet !== null ? `${config.maxStakePerBet} pts` : 'Unlimited',
                },
                { label: 'Effective From Race', value: config.effectiveFromRace },
              ].map(({ label, value }) => (
                <div key={label} className="rounded-md border border-border px-4 py-3">
                  <dt className="text-xs text-text-muted mb-1">{label}</dt>
                  <dd className="text-sm font-semibold text-text-primary">{String(value)}</dd>
                </div>
              ))}
            </dl>
          )}
          <p className="mt-4 text-xs text-text-muted">
            Config changes are not yet supported from the web UI. Contact the platform admin.
          </p>
        </Card>
      )}

      {/* Tab: Members (admin only) */}
      {tabIs('Members') && isAdmin && (
        <Card header={<span className="font-semibold text-text-primary">Members</span>} noPadding>
          <div className="p-3 space-y-1">
            {membersError ? (
              <ErrorState message="Couldn’t load members." onRetry={() => setReload((n) => n + 1)} />
            ) : !members || members.length === 0 ? (
              <EmptyState title="No members yet" description="Share the invite code to fill your league." />
            ) : (
              members.map((m) => (
                <div
                  key={m.userId}
                  className="flex items-center gap-3 rounded-md px-3 py-2.5 hover:bg-surface-raised transition-colors"
                >
                  <Avatar name={m.username} size="sm" />
                  <span className="flex-1 text-sm font-medium text-text-primary">
                    {m.username}
                    {m.isAdmin && (
                      <span className="ml-2 text-xs text-text-muted">(admin)</span>
                    )}
                    {m.userId === user?.id && (
                      <span className="ml-1 text-xs text-text-muted">(you)</span>
                    )}
                  </span>
                  {!m.isAdmin && m.userId !== user?.id && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={transferring && confirmTransferUserId === m.userId}
                      onClick={() => setConfirmTransferUserId(m.userId)}
                    >
                      Make admin
                    </Button>
                  )}
                  {!m.isAdmin && m.userId !== user?.id && (
                    <Button
                      variant="danger"
                      size="sm"
                      loading={removingId === m.userId}
                      onClick={() => setConfirmRemoveUserId(m.userId)}
                    >
                      Remove
                    </Button>
                  )}
                </div>
              ))
            )}
          </div>
        </Card>
      )}
      </div>

      {config && (
        <Modal open={rulesOpen} onClose={() => setRulesOpen(false)} title="How points work" description={`Scoring in ${league.name}`} size="lg">
          <div className="max-h-[65vh] overflow-y-auto pr-1"><HowPointsWork config={config} /></div>
        </Modal>
      )}

      {/* Confirm leave modal */}
      <Modal
        open={confirmLeaveOpen}
        onClose={() => setConfirmLeaveOpen(false)}
        title="Leave League"
        size="sm"
      >
        {isAdmin && league.memberCount > 1 ? (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary">
              You’re the admin of <strong className="text-text-primary">{league.name}</strong>. Make
              another member admin in the Members tab, then you can leave.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmLeaveOpen(false)}>
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setConfirmLeaveOpen(false)
                  setActiveTab('Members')
                }}
              >
                Go to Members
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary">
              {isAdmin ? (
                <>
                  You’re the last member, so <strong className="text-text-primary">{league.name}</strong>{' '}
                  will be deleted.
                </>
              ) : (
                <>
                  Leave <strong className="text-text-primary">{league.name}</strong>? Your points in this
                  league are removed. Your predictions still count in your other leagues.
                </>
              )}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmLeaveOpen(false)}>
                Cancel
              </Button>
              <Button variant="danger-solid" size="sm" loading={leaving} onClick={() => void handleLeave()}>
                {isAdmin ? 'Delete league' : 'Leave'}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm transfer admin modal */}
      <Modal
        open={confirmTransferUserId !== null}
        onClose={() => setConfirmTransferUserId(null)}
        title="Make admin"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            Make <strong className="text-text-primary">{confirmTransferUserId ? usernameFor(confirmTransferUserId) : ''}</strong>{' '}
            the admin of {league.name}? You’ll become a regular member and can’t change settings anymore.
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setConfirmTransferUserId(null)}>
              Cancel
            </Button>
            <Button
              size="sm"
              loading={transferring}
              onClick={() => {
                if (confirmTransferUserId) void handleTransferAdmin(confirmTransferUserId)
              }}
            >
              Make admin
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirm remove member modal */}
      <Modal
        open={confirmRemoveUserId !== null}
        onClose={() => setConfirmRemoveUserId(null)}
        title="Remove Member"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            Remove{' '}
            <strong className="text-text-primary">
              {confirmRemoveUserId ? usernameFor(confirmRemoveUserId) : 'this member'}
            </strong>{' '}
            from the league?
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setConfirmRemoveUserId(null)}>
              Cancel
            </Button>
            <Button
              variant="danger-solid"
              size="sm"
              loading={removingId === confirmRemoveUserId}
              onClick={() => {
                if (confirmRemoveUserId) void handleRemoveMember(confirmRemoveUserId)
              }}
            >
              Remove
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default LeagueDetailPage
