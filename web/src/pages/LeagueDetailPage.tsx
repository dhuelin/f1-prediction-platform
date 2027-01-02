import { inviteUrl, shareInvite } from '@/lib/invite'
import { prepareShareFile, raceLabel, shareFile, shareFileName, standingsRows } from '@/lib/shareImage'
import * as f1Api from '@/api/f1data'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ReportNameModal } from '@/components/ReportNameModal'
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
import { LeagueRulesEditor } from '@/components/LeagueRulesEditor'
import { Icon } from '@/components/ui/Icon'
import { LastRoundPoints, PlacesMoved } from '@/components/RoundChange'
import { useT, type MessageId } from '@/i18n'

// ---------------------------------------------------------------------------
// Tabs
// ---------------------------------------------------------------------------
type TabKey = 'Standings' | 'Picks' | 'Settings' | 'Members'

const TAB_LABELS: Record<TabKey, MessageId> = {
  Standings: 'league.tab.standings',
  Picks: 'league.tab.picks',
  Settings: 'league.tab.settings',
  Members: 'league.tab.members',
}

const tabId = (tab: string) => `league-tab-${tab.toLowerCase()}`

/** WAI-ARIA tabs: arrow keys move between tabs, only the active one is in the tab order (#182). */
function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: TabKey[]
  active: TabKey
  onChange: (tab: TabKey) => void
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
    <div className="border-b border-border">
    <div role="tablist" aria-label={t('league.sections')} className="flex gap-4 overflow-x-auto">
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
            // The underline is neutral: red is for the primary action and Live.
            'min-h-11 shrink-0 border-b-[3px] px-1 text-[15px] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-fill',
            active === tab
              ? 'border-text-primary text-text-primary'
              : 'border-transparent text-text-muted hover:text-text-primary',
          )}
        >
          {t(TAB_LABELS[tab])}
        </button>
      ))}
    </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Standings
// ---------------------------------------------------------------------------
const MEDAL: Record<number, string> = { 1: 'text-gold', 2: 'text-silver', 3: 'text-bronze' }

/** Step height and visual slot by rank; ties share a rank, so they share a height. */
const STEP: Record<number, string> = { 1: 'h-24', 2: 'h-16', 3: 'h-12' }
const SLOT = ['order-2', 'order-1', 'order-3']

/** The top three as a podium. Read out in rank order; shown as second, first, third. */
function Podium({
  top,
  usernameFor,
  currentUserId,
}: {
  top: Standing[]
  usernameFor: (userId: string) => string
  currentUserId?: string
}) {
  const t = useT()
  return (
    <ol className="grid grid-cols-3 items-end gap-2 px-3 pb-4 pt-5" aria-label={t('league.podium')}>
      {top.map((s, i) => {
        const me = s.userId === currentUserId
        const name = usernameFor(s.userId)
        return (
          <li key={s.userId} className={cn('flex min-w-0 flex-col items-center', SLOT[i])}>
            <Avatar name={name} size={i === 0 ? 'lg' : 'md'} me={me} />
            <span className="mt-2 max-w-full truncate text-sm font-semibold text-text-primary">{name}</span>
            {me && <span className="text-[13px] text-text-muted">{t('league.you')}</span>}
            <span className="font-display text-xl font-bold tabular-nums text-text-primary">
              <span aria-hidden="true">{s.totalPoints}</span>
              <span className="sr-only">{t('common.points', { count: s.totalPoints })}</span>
            </span>
            <LastRoundPoints points={s.lastRoundPoints} className="max-w-full truncate text-center text-[13px] leading-tight text-text-muted" />
            <PlacesMoved change={s.rankChange} className="mt-0.5" />
            <div className={cn('mt-2 flex w-full items-start justify-center rounded-t-xl bg-surface-3 pt-1.5', STEP[s.rank] ?? 'h-12')}>
              <span aria-hidden="true" className={cn('font-display text-3xl font-bold leading-none', MEDAL[s.rank] ?? 'text-text-muted')}>{s.rank}</span>
              <span className="sr-only">{t('league.rankA11y', { rank: s.rank })}</span>
            </div>
          </li>
        )
      })}
    </ol>
  )
}

function StandingRow({
  standing,
  username,
  isCurrentUser,
  gap,
}: {
  standing: Standing
  /** Joined in from GET /leagues/{id}/members — standings carry only user ids. */
  username: string
  isCurrentUser: boolean
  /** Points behind the leader; 0 for the leader. */
  gap: number
}) {
  const t = useT()
  return (
    <li
      className={cn(
        'relative flex min-h-14 items-center gap-3 px-4 py-2',
        isCurrentUser && 'bg-surface-3',
      )}
    >
      {/* Own row: a neutral bar and a tint; the avatar keeps its "you" ring (docs/DESIGN.md). */}
      {isCurrentUser && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px] bg-text-primary" />}
      <span className="flex w-7 shrink-0 flex-col items-center gap-0.5">
        <span className={cn('font-display text-xl font-bold leading-none tabular-nums', MEDAL[standing.rank] ?? 'text-text-secondary')}>
          <span aria-hidden="true">{standing.rank}</span>
          <span className="sr-only">{t('league.rankA11y', { rank: standing.rank })}</span>
        </span>
        <PlacesMoved change={standing.rankChange} />
      </span>
      <Avatar name={username} size="sm" me={isCurrentUser} />
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-1.5">
          <span className="truncate text-[15px] font-medium text-text-primary">{username}</span>
          {isCurrentUser && <span className="shrink-0 text-[13px] text-text-muted">{t('league.you')}</span>}
        </span>
        <LastRoundPoints points={standing.lastRoundPoints} className="block truncate text-[13px] text-text-muted" />
        {standing.seasonPoints > 0 && (
          <span className="block text-[13px] text-text-muted">{t('league.seasonPoints', { points: standing.seasonPoints })}</span>
        )}
      </span>
      <span className="w-10 text-right text-[13px] tabular-nums text-text-muted">
        {gap > 0 && (
          <>
            <span aria-hidden="true">{t('league.gap', { points: gap })}</span>
            <span className="sr-only">{t('league.gapBehind', { points: gap })}</span>
          </>
        )}
      </span>
      <span className="w-12 text-right font-display text-xl font-bold tabular-nums text-text-primary">
        <span aria-hidden="true">{standing.totalPoints}</span>
        <span className="sr-only">{t('common.points', { count: standing.totalPoints })}</span>
      </span>
    </li>
  )
}

// ---------------------------------------------------------------------------
// LeagueDetailPage
// ---------------------------------------------------------------------------
export function LeagueDetailPage() {
  const t = useT()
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
  const [reportOpen, setReportOpen] = useState(false)
  const [rulesSavedNote, setRulesSavedNote] = useState<string | null>(null)

  // Standings carry user ids only; names come from the members endpoint.
  const usernameById = new Map((members ?? []).map((m) => [m.userId, m.username]))
  const usernameFor = (userId: string) =>
    usernameById.get(userId) ?? t('league.unknownUser', { id: userId.slice(0, 8) })

  const isAdmin = user?.id === league?.adminUserId
  usePageTitle(league?.name ?? t('league.pageTitle'))

  // Picks are for members only; a public league's page is open to anyone.
  const isMember = !!user && (members ?? []).some((m) => m.userId === user.id)
  const availableTabs: TabKey[] = ['Standings', ...(isMember ? ['Picks' as const] : []), ...(isAdmin ? ['Settings' as const, 'Members' as const] : [])]
  const activeTab: TabKey = availableTabs.find((tab) => tab.toLowerCase() === searchParams.get('tab')?.toLowerCase()) ?? 'Standings'
  const tabIs = (name: TabKey) => activeTab === name
  const setActiveTab = (name: TabKey) =>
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
        setError(errorMessage(leagueData.reason, { 404: t('league.notFound'), 403: t('league.private') }))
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
      setActionError(t('league.leaveError', { reason: errorMessage(err, { 409: t('league.leaveAdminFirst') }) }))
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
      .getPlayedCalendar()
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
        title: lastRace ? t('league.standingsAfter', { race: lastRace }) : t('league.tab.standings'),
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
      const result = await shareFile(file, t('league.shareStandingsTitle', { league: league.name }), t('league.shareStandingsText', { league: league.name }))
      if (result === 'downloaded') setStandingsNote(t('predict.imageSaved'))
    } catch {
      setStandingsNote(t('predict.imageError'))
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
      if (result === 'copied') setShareNote(t('league.inviteCopied'))
    } catch {
      setShareNote(t('league.copyLink', { url }))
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
      setActionError(t('league.transferError', { reason: errorMessage(err) }))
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
      setActionError(t('league.removeError', { reason: errorMessage(err, { 422: t('league.transferFirst') }) }))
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

  const ranked = [...(standings ?? [])].sort((a, b) => a.rank - b.rank)
  const leaderPoints = ranked[0]?.totalPoints ?? 0
  // A podium needs three ranked members who are not all level; otherwise it is a plain list.
  const showPodium = ranked.length >= 3 && ranked[0].totalPoints !== ranked[2].totalPoints
  const listed = showPodium ? ranked.slice(3) : ranked

  return (
    <div className="mx-auto max-w-5xl px-4 py-4 lg:py-8">
      {/* Header */}
      <header className="mb-5">
        <div>
          <div className="min-w-0">
            <div className="mb-1 flex flex-wrap items-center gap-2">
              <h1 className="font-display text-[28px] font-semibold leading-tight text-text-primary lg:text-[32px]">{league.name}</h1>
              <Badge variant="default">{t(league.visibility === 'PRIVATE' ? 'league.visibility.PRIVATE' : 'league.visibility.PUBLIC')}</Badge>
              {league.global && <Badge variant="default">{t('leagues.global')}</Badge>}
              {league.founding && <Badge variant="default">{t('league.founding')}</Badge>}
            </div>
            <p className="text-[13px] text-text-secondary">
              {config
                ? t('league.metaDepth', { count: league.memberCount, depth: config.predictionDepth })
                : t('league.meta', { count: league.memberCount })}
              {config && (
                <button type="button" onClick={() => setRulesOpen(true)}
                  className="ml-2 rounded font-semibold text-text-primary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill">
                  {t('predict.howPointsWork')}
                </button>
              )}
            </p>
            {/* The main action only while the league still needs its first members. */}
            {(league.inviteCode || (inviteUrl(league) && !league.global)) && (
              <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 sm:justify-start">
                {league.inviteCode && (
                  <p className="text-[13px] text-text-muted">
                    {t('league.inviteCode')}
                    <span className="ml-1.5 font-display text-[15px] font-semibold tracking-wider text-text-primary">{league.inviteCode}</span>
                  </p>
                )}
                {inviteUrl(league) && !league.global && (
                  <Button size="sm" variant={league.memberCount <= 2 ? 'primary' : 'outline'} onClick={() => void handleShare()}>
                    <Icon name="share" size={16} />
                    {t('league.shareInvite')}
                  </Button>
                )}
              </div>
            )}
            <p className="text-[13px] text-text-secondary" role="status" aria-live="polite">
              {shareNote}
            </p>
          </div>
        </div>
      </header>

      {actionError && (
        <div role="alert" className="mb-4 rounded-xl border border-danger/40 bg-brand-tint px-4 py-3 text-sm text-danger">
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
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold text-text-primary">{t('league.tab.standings')}</span>
              {ranked.length > 0 && (
                <div className="flex shrink-0 items-center gap-3">
                  <span className="hidden text-[13px] text-text-muted sm:inline">
                    {t('league.ranked', { count: ranked.length })}
                  </span>
                  <Button
                    size="sm"
                    variant="outline"
                    loading={sharingStandings}
                    onClick={() => void handleShareStandings()}
                  >
                    <Icon name="share" size={16} />
                    <span className="whitespace-nowrap">{t('league.shareStandings')}</span>
                  </Button>
                </div>
              )}
            </div>
          }
          noPadding
        >
          <p
            className={cn('px-4 text-[13px] text-text-secondary', standingsNote && 'pt-3')}
            role="status"
            aria-live="polite"
          >
            {standingsNote}
          </p>
          {standingsError ? (
            <div className="p-3">
              <ErrorState message={t('league.standingsError')} onRetry={() => setReload((n) => n + 1)} />
            </div>
          ) : ranked.length === 0 ? (
            <div className="p-3">
              <EmptyState
                title={t('league.noStandingsTitle')}
                description={t('league.noStandingsBody')}
              />
            </div>
          ) : (
            <>
              {showPodium && <Podium top={ranked.slice(0, 3)} usernameFor={usernameFor} currentUserId={user?.id} />}
              {listed.length > 0 && (
                <>
                  <div className="flex items-center gap-3 border-y border-border px-4 py-1.5 font-display text-xs font-semibold uppercase tracking-[0.08em] text-text-muted" aria-hidden="true">
                    <span className="flex-1" />
                    <span className="w-10 text-right">{t('league.gapHeader')}</span>
                    <span className="w-12 text-right">{t('league.pointsHeader')}</span>
                  </div>
                  <ol className="divide-y divide-border">
                    {listed.map((standing) => (
                      <StandingRow
                        key={standing.userId}
                        standing={standing}
                        username={usernameFor(standing.userId)}
                        isCurrentUser={standing.userId === user?.id}
                        gap={leaderPoints - standing.totalPoints}
                      />
                    ))}
                  </ol>
                </>
              )}
            </>
          )}
        </Card>
      )}

      {tabIs('Standings') && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          {!league.global && (
            <Button variant="danger" size="sm" onClick={() => setConfirmLeaveOpen(true)}>
              {t('league.leave')}
            </Button>
          )}
          <button type="button" onClick={() => setReportOpen(true)}
            className="ml-auto min-h-11 rounded px-2 text-[13px] text-text-secondary underline underline-offset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill">
            {t('reportName.title')}
          </button>
        </div>
      )}

      {/* Tab: Picks (#215) */}
      {tabIs('Picks') && leagueId && (
        <Card noPadding>
          <LeaguePicksPanel leagueId={leagueId} currentUserId={user?.id} />
        </Card>
      )}

      {/* Tab: Settings = the league's rules (admin only, #292) */}
      {tabIs('Settings') && isAdmin && leagueId && (
        <Card header={<span className="font-semibold text-text-primary">{t('league.scoringConfig')}</span>}>
          {!config ? (
            <ErrorState message={t('league.configError')} onRetry={() => setReload((n) => n + 1)} />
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
      {tabIs('Members') && isAdmin && (
        <Card header={<span className="font-semibold text-text-primary">{t('league.tab.members')}</span>} noPadding>
          {membersError ? (
            <div className="p-3">
              <ErrorState message={t('league.membersError')} onRetry={() => setReload((n) => n + 1)} />
            </div>
          ) : !members || members.length === 0 ? (
            <div className="p-3">
              <EmptyState title={t('league.noMembersTitle')} description={t('league.noMembersBody')} />
            </div>
          ) : (
            <ul className="divide-y divide-border">
              {members.map((m) => (
                <li key={m.userId} className="flex min-h-14 flex-wrap items-center gap-3 px-4 py-2">
                  <Avatar name={m.username} size="sm" me={m.userId === user?.id} />
                  <span className="min-w-0 flex-1 basis-40 truncate text-[15px] font-medium text-text-primary">
                    {m.username}
                    {m.userId === user?.id && <span className="ml-1.5 text-[13px] font-normal text-text-muted">{t('league.you')}</span>}
                  </span>
                  {m.isAdmin && <Badge variant="default">{t('league.admin')}</Badge>}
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
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      </div>

      {config && (
        <Modal open={rulesOpen} onClose={() => setRulesOpen(false)} title={t('predict.howPointsWork')} description={t('predict.scoringIn', { league: league.name })} size="lg">
          <div className="max-h-[65vh] overflow-y-auto pr-1"><HowPointsWork config={config} /></div>
        </Modal>
      )}

      <ReportNameModal
        open={reportOpen}
        onClose={() => setReportOpen(false)}
        names={[
          ...(league.global ? [] : [{ kind: 'LEAGUE' as const, id: league.id, name: league.name }]),
          ...(members ?? []).filter((m) => m.userId !== user?.id)
            .map((m) => ({ kind: 'PLAYER' as const, id: m.userId, name: m.username }))
            .sort((a, b) => a.name.localeCompare(b.name)),
        ]}
      />

      {/* Confirm leave modal */}
      <Modal
        open={confirmLeaveOpen}
        onClose={() => setConfirmLeaveOpen(false)}
        title={t('league.leaveTitle')}
        size="sm"
      >
        {isAdmin && league.memberCount > 1 ? (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary">{t('league.leaveAdminBody', { league: league.name })}</p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmLeaveOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button
                size="sm"
                onClick={() => {
                  setConfirmLeaveOpen(false)
                  setActiveTab('Members')
                }}
              >
                {t('league.goToMembers')}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            <p className="text-sm text-text-secondary">
              {t(isAdmin ? 'league.leaveLastBody' : 'league.leaveBody', { league: league.name })}
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setConfirmLeaveOpen(false)}>
                {t('common.cancel')}
              </Button>
              <Button variant="danger-solid" size="sm" loading={leaving} onClick={() => void handleLeave()}>
                {t(isAdmin ? 'league.deleteLeague' : 'league.leaveConfirm')}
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
            {t('league.makeAdminBody', { name: confirmTransferUserId ? usernameFor(confirmTransferUserId) : '', league: league.name })}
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
            {t('league.removeBody', { name: confirmRemoveUserId ? usernameFor(confirmRemoveUserId) : '' })}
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
