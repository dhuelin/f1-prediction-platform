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
import { errorMessage, httpStatus } from '@/lib/errors'
import { useAuthStore } from '@/store/authStore'
import * as leaguesApi from '@/api/leagues'
import type { League, LeagueMember, LeagueScoringConfig, Standing } from '@/api/types'
import { cn } from '@/lib/utils'
import { HowPointsWork } from '@/components/HowPointsWork'
import { LeaguePicksPanel } from '@/components/LeaguePicksPanel'
import { LeagueRulesEditor } from '@/components/LeagueRulesEditor'
import { useT, useTRich, type MessageId } from '@/i18n'

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
type Tab = 'standings' | 'picks' | 'rules' | 'members'
const TAB_LABEL: Record<Tab, MessageId> = {
  standings: 'league.tabStandings',
  picks: 'league.tabPicks',
  rules: 'league.tabRules',
  members: 'league.tabMembers',
}
const tabId = (tab: Tab) => `league-tab-${tab}`

/** WAI-ARIA tabs: arrow keys move between tabs, only the active one is in the tab order (#182). */
function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: Tab[]
  active: Tab
  onChange: (tab: Tab) => void
}) {
  const t = useT()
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
    <div role="tablist" aria-label={t('league.sections')} className="flex gap-1 rounded-lg border border-border bg-surface p-1 w-fit">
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
          {t(TAB_LABEL[tab])}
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
  const t = useT()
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
          <span className="ml-1.5 text-xs text-text-muted">{t('league.you')}</span>
        )}
      </span>
      <span className="text-right">
        <span className="block text-sm font-semibold text-text-primary tabular-nums">
          {standing.totalPoints}
        </span>
        {standing.seasonPoints > 0 && (
          <span className="block text-xs text-text-muted tabular-nums">
            {t('league.inclSeason', { points: standing.seasonPoints })}
          </span>
        )}
      </span>
      <span className="w-14 text-right text-xs text-text-muted">{t('league.ptsUnit')}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// LeagueDetailPage
// ---------------------------------------------------------------------------
export function LeagueDetailPage() {
  const t = useT()
  const tRich = useTRich()
  const strong = (chunks: React.ReactNode[]) => <strong className="text-text-primary">{chunks}</strong>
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
  const [rulesSavedNote, setRulesSavedNote] = useState<string | null>(null)

  // Standings carry user ids only; names come from the members endpoint.
  const usernameById = new Map((members ?? []).map((m) => [m.userId, m.username]))
  const usernameFor = (userId: string) =>
    usernameById.get(userId) ?? t('league.unknownUser', { id: userId.slice(0, 8) })

  const isAdmin = user?.id === league?.adminUserId
  usePageTitle(league?.name ?? t('league.pageTitle'))

  // Picks are for members only; a public league's page is open to anyone.
  const isMember = !!user && (members ?? []).some((m) => m.userId === user.id)
  const availableTabs: Tab[] = ['standings', ...(isMember ? ['picks' as const] : []), ...(isAdmin ? ['rules' as const, 'members' as const] : [])]
  // ?tab=settings is the old name of the rules tab.
  const tabParam = searchParams.get('tab')?.toLowerCase().replace(/^settings$/, 'rules')
  const activeTab = availableTabs.find((x) => x === tabParam) ?? 'standings'
  const tabIs = (name: Tab) => activeTab === name
  const setActiveTab = (name: Tab) =>
    setSearchParams(name === 'standings' ? {} : { tab: name }, { replace: true })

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
        setError(errorMessage(leagueData.reason, { 404: t('league.notFound'), 403: t('league.privateNotMember') }))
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
  }, [leagueId, reload, t])

  async function handleLeave() {
    if (!leagueId || !user) return
    setLeaving(true)
    try {
      setActionError(null)
      await leaguesApi.leaveLeague(leagueId)
      navigate('/leagues', { replace: true })
      return
    } catch (err: unknown) {
      setActionError(httpStatus(err) === 409
        ? t('league.leaveAdminFirst')
        : t('league.leaveError', { reason: errorMessage(err) }))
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
        title: lastRace ? t('league.standingsAfter', { race: lastRace }) : t('league.tabStandings'),
        rows: standingsRows(standings, (id) => nameById.get(id) ?? t('league.unknownUser', { id: id.slice(0, 8) }), user?.id),
      },
      shareFileName(league.name),
    )
    standingsFile.current.catch(() => {
      // Reported when the user clicks Share.
    })
  }, [league, standings, members, user?.id, lastRace, t])

  async function handleShareStandings() {
    if (!league || !standingsFile.current) return
    setSharingStandings(true)
    setStandingsNote(null)
    try {
      const file = await standingsFile.current
      const result = await shareFile(file, t('league.shareTitle', { name: league.name }), t('league.shareText', { name: league.name }))
      if (result === 'downloaded') setStandingsNote(t('league.imageSaved'))
    } catch {
      setStandingsNote(t('league.imageError'))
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
      if (result === 'copied') setShareNote(t('leagues.inviteCopied'))
    } catch {
      setShareNote(t('leagues.copyLink', { url }))
    }
  }

  async function handleTransferAdmin(newAdminId: string) {
    if (!leagueId) return
    setTransferring(true)
    setActionError(null)
    try {
      await leaguesApi.transferAdmin(leagueId, newAdminId)
      setActiveTab('standings')
      setReload((n) => n + 1)
    } catch (err: unknown) {
      setActionError(t('league.makeAdminError', { reason: errorMessage(err) }))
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
      setActionError(t('league.removeError', { reason: errorMessage(err, { 422: t('league.removeSelf') }) }))
    } finally {
      setRemovingId(null)
      setConfirmRemoveUserId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-96 items-center justify-center">
        <Loader size="lg" label={t('league.loading')} />
      </div>
    )
  }

  if (error || !league) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-8">
        <Card>
          <ErrorState
            message={error ?? t('league.notFound')}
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
              <Badge variant="default">{t(league.visibility === 'PRIVATE' ? 'league.private' : 'league.public')}</Badge>
              {league.founding && <Badge variant="primary">{t('leagues.founding')}</Badge>}
            </div>
            <p className="text-sm text-text-muted">
              {t('leagues.members', { count: league.memberCount })}
              {config && t('common.separator')}
              {config && t('league.topN', { depth: config.predictionDepth })}
              {config && (
                <>
                  {t('common.separator')}
                  <button type="button" onClick={() => setRulesOpen(true)}
                    className="text-brand underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill rounded">
                    {t('league.howPointsWork')}
                  </button>
                </>
              )}
            </p>
            {league.inviteCode && (
              <p className="mt-1 text-xs text-text-muted">
                {tRich('league.inviteCodeLine', {
                  code: league.inviteCode,
                  c: (chunks) => <span className="font-mono text-text-primary">{chunks}</span>,
                })}
              </p>
            )}
          </div>

          <div className="flex flex-col items-end gap-2">
            <div className="flex gap-2">
              {inviteUrl(league) && (
                <Button size="sm" onClick={() => void handleShare()}>
                  {t('leagues.shareInvite')}
                </Button>
              )}
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmLeaveOpen(true)}
              >
                {t('league.leave')}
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
      {tabIs('standings') && (
        <Card
          header={
            <div className="flex items-center justify-between">
              <span className="font-semibold text-text-primary">{t('league.tabStandings')}</span>
              {standings && standings.length > 0 && (
                <div className="flex items-center gap-3">
                  <span className="text-xs text-text-muted">
                    {t('league.ranked', { count: standings.length })}
                  </span>
                  <Button
                    size="sm"
                    variant="secondary"
                    loading={sharingStandings}
                    onClick={() => void handleShareStandings()}
                  >
                    {t('league.shareStandings')}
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
              <ErrorState message={t('league.standingsError')} onRetry={() => setReload((n) => n + 1)} />
            ) : !standings || standings.length === 0 ? (
              <EmptyState
                title={t('league.standingsEmptyTitle')}
                description={t('league.standingsEmptyBody')}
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
      {tabIs('picks') && leagueId && (
        <Card>
          <LeaguePicksPanel leagueId={leagueId} currentUserId={user?.id} />
        </Card>
      )}

      {/* Tab: Rules (admin only, #292) */}
      {tabIs('rules') && isAdmin && leagueId && (
        <Card header={<span className="font-semibold text-text-primary">{t('league.rulesTitle')}</span>}>
          {!config ? (
            <ErrorState message={t('league.rulesError')} onRetry={() => setReload((n) => n + 1)} />
          ) : (
            <LeagueRulesEditor
              key={`${config.id}-${config.effectiveFromRace}`}
              leagueId={leagueId}
              config={config}
              savedNote={rulesSavedNote}
              onEdit={() => setRulesSavedNote(null)}
              onSaved={(saved, note) => {
                setConfig(saved)
                setRulesSavedNote(note)
              }}
            />
          )}
        </Card>
      )}

      {/* Tab: Members (admin only) */}
      {tabIs('members') && isAdmin && (
        <Card header={<span className="font-semibold text-text-primary">{t('league.tabMembers')}</span>} noPadding>
          <div className="p-3 space-y-1">
            {membersError ? (
              <ErrorState message={t('league.membersError')} onRetry={() => setReload((n) => n + 1)} />
            ) : !members || members.length === 0 ? (
              <EmptyState title={t('league.membersEmptyTitle')} description={t('league.membersEmptyBody')} />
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
                      <span className="ml-2 text-xs text-text-muted">{t('league.adminTag')}</span>
                    )}
                    {m.userId === user?.id && (
                      <span className="ml-1 text-xs text-text-muted">{t('league.you')}</span>
                    )}
                  </span>
                  {!m.isAdmin && m.userId !== user?.id && (
                    <Button
                      variant="secondary"
                      size="sm"
                      loading={transferring && confirmTransferUserId === m.userId}
                      onClick={() => setConfirmTransferUserId(m.userId)}
                    >
                      {t('league.makeAdmin')}
                    </Button>
                  )}
                  {!m.isAdmin && m.userId !== user?.id && (
                    <Button
                      variant="danger"
                      size="sm"
                      loading={removingId === m.userId}
                      onClick={() => setConfirmRemoveUserId(m.userId)}
                    >
                      {t('league.remove')}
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
        <Modal open={rulesOpen} onClose={() => setRulesOpen(false)} title={t('league.howPointsWork')} description={t('league.scoringIn', { name: league.name })} size="lg">
          <div className="max-h-[65vh] overflow-y-auto pr-1"><HowPointsWork config={config} /></div>
        </Modal>
      )}

      {/* Confirm leave modal */}
      <Modal
        open={confirmLeaveOpen}
        onClose={() => setConfirmLeaveOpen(false)}
        title={t('league.leave')}
        size="sm"
      >
        {isAdmin && league.memberCount > 1 ? (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary">
              {tRich('league.leaveAdminBody', { name: league.name, b: strong })}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmLeaveOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setConfirmLeaveOpen(false)
                  setActiveTab('members')
                }}
              >
                {t('league.goToMembers')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary">
              {isAdmin
                ? tRich('league.lastMemberBody', { name: league.name, b: strong })
                : tRich('league.leaveBody', { name: league.name, b: strong })}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmLeaveOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button variant="danger-solid" size="sm" loading={leaving} onClick={() => void handleLeave()}>
                {isAdmin ? t('league.deleteLeague') : t('league.leaveShort')}
              </Button>
            </div>
          </div>
        )}
      </Modal>

      {/* Confirm transfer admin modal */}
      <Modal
        open={confirmTransferUserId !== null}
        onClose={() => setConfirmTransferUserId(null)}
        title={t('league.makeAdmin')}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            {tRich('league.makeAdminBody', {
              member: confirmTransferUserId ? usernameFor(confirmTransferUserId) : '',
              name: league.name,
              b: strong,
            })}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setConfirmTransferUserId(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              size="sm"
              loading={transferring}
              onClick={() => {
                if (confirmTransferUserId) void handleTransferAdmin(confirmTransferUserId)
              }}
            >
              {t('league.makeAdmin')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Confirm remove member modal */}
      <Modal
        open={confirmRemoveUserId !== null}
        onClose={() => setConfirmRemoveUserId(null)}
        title={t('league.removeTitle')}
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-text-secondary">
            {tRich('league.removeBody', {
              member: confirmRemoveUserId ? usernameFor(confirmRemoveUserId) : t('league.thisMember'),
              b: strong,
            })}
          </p>
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setConfirmRemoveUserId(null)}>
              {t('common.cancel')}
            </Button>
            <Button
              variant="danger-solid"
              size="sm"
              loading={removingId === confirmRemoveUserId}
              onClick={() => {
                if (confirmRemoveUserId) void handleRemoveMember(confirmRemoveUserId)
              }}
            >
              {t('league.remove')}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default LeagueDetailPage
