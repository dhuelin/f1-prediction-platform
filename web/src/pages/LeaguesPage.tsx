import { useEffect, useRef, useState } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { Link, useNavigate } from 'react-router-dom'
import { inviteUrl, shareInvite } from '@/lib/invite'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { Card } from '@/components/ui/Card'
import { Modal } from '@/components/ui/Modal'
import { Icon } from '@/components/ui/Icon'
import { Segmented } from '@/components/ui/Segmented'
import { Loader } from '@/components/ui/Loader'
import { EmptyState, ErrorState } from '@/components/ui/StateMessage'
import { errorMessage, httpStatus } from '@/lib/errors'
import { useAuthStore } from '@/store/authStore'
import * as leaguesApi from '@/api/leagues'
import * as scoringApi from '@/api/scoring'
import type { League, MyLeagueTotal, RuleSet } from '@/api/types'
import { useT, type MessageId } from '@/i18n'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// League card
// ---------------------------------------------------------------------------
function LeagueText({ league }: { league: League }) {
  const t = useT()
  return (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 truncate font-semibold text-text-primary">{league.name}</span>
        {league.global && <Badge variant="default" size="sm">{t('leagues.global')}</Badge>}
        {league.founding && <Badge variant="default" size="sm">{t('leagues.founding')}</Badge>}
      </span>
      <span className="mt-0.5 block text-[13px] text-text-muted">
        {t(league.visibility === 'PRIVATE' ? 'leagues.membersPrivate' : 'leagues.members', { count: league.memberCount })}
      </span>
    </>
  )
}

const cardClass = 'flex min-h-[72px] items-center gap-3 rounded-xl border border-card-border bg-surface px-4 py-3 transition-colors hover:bg-surface-raised'

/** One of my leagues, with my place and points in it; `total` is null while unknown. */
function MyLeagueCard({ league, total }: { league: League; total: MyLeagueTotal | null }) {
  const t = useT()
  return (
    <Link to={`/leagues/${league.id}`} className={cn(cardClass, 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill')}>
      <span className="w-10 shrink-0 text-center">
        <span aria-hidden="true" className={cn('block font-display text-[28px] font-bold leading-none', total ? 'text-text-primary' : 'text-text-muted')}>
          {total?.rank ?? t('common.none')}
        </span>
        {total && <span aria-hidden="true" className="block text-xs text-text-muted">{t('home.ofMembers', { count: total.players })}</span>}
        {total && <span className="sr-only">{t('leagues.yourPlace', { rank: total.rank, players: total.players })}</span>}
      </span>
      <span className="min-w-0 flex-1"><LeagueText league={league} /></span>
      {total && (
        <span className="shrink-0 font-display text-2xl font-bold tabular-nums text-text-primary">
          <span aria-hidden="true">{total.totalPoints}</span>
          <span className="sr-only">{t('common.points', { count: total.totalPoints })}</span>
        </span>
      )}
      <Icon name="chevronRight" size={18} className="shrink-0 text-text-muted" />
    </Link>
  )
}

/** A public league to join. */
function PublicLeagueCard({ league, onJoin, joining }: { league: League; onJoin: (league: League) => void; joining: boolean }) {
  const t = useT()
  return (
    <div className={cardClass}>
      <Link to={`/leagues/${league.id}`} className="min-w-0 flex-1 underline-offset-4 hover:underline"><LeagueText league={league} /></Link>
      <Button variant="secondary" size="sm" loading={joining} onClick={() => onJoin(league)}>{t('leagues.join')}</Button>
    </div>
  )
}

/** The rule sets offered when creating a league (#291); the server owns the numbers. */
const RULE_SETS: { id: RuleSet; name: MessageId; summary: MessageId }[] = [
  { id: 'CLASSIC', name: 'leagues.rules.classic', summary: 'leagues.rules.classicSummary' },
  { id: 'CASUAL', name: 'leagues.rules.casual', summary: 'leagues.rules.casualSummary' },
  { id: 'EXPERT', name: 'leagues.rules.expert', summary: 'leagues.rules.expertSummary' },
  { id: 'HIGH_STAKES', name: 'leagues.rules.highStakes', summary: 'leagues.rules.highStakesSummary' },
]

// ---------------------------------------------------------------------------
// LeaguesPage
// ---------------------------------------------------------------------------
export function LeaguesPage() {
  const t = useT()
  usePageTitle(t('leagues.pageTitle'))
  const navigate = useNavigate()
  const { user } = useAuthStore()

  const [activeTab, setActiveTab] = useState<'mine' | 'browse'>('mine')
  const [myLeagues, setMyLeagues] = useState<League[]>([])
  const [publicLeagues, setPublicLeagues] = useState<League[]>([])
  const [totals, setTotals] = useState<Map<string, MyLeagueTotal>>(new Map())
  const [loading, setLoading] = useState(true)
  const [mineError, setMineError] = useState<string | null>(null)
  const [browseError, setBrowseError] = useState<string | null>(null)
  const fetchSeq = useRef(0)
  const [actionError, setActionError] = useState<string | null>(null)

  // Join by code modal
  const [joinModalOpen, setJoinModalOpen] = useState(false)
  const [joinCode, setJoinCode] = useState('')
  const [joinError, setJoinError] = useState<string | null>(null)
  const [joining, setJoining] = useState(false)

  // Create modal
  const [createModalOpen, setCreateModalOpen] = useState(false)
  const [createName, setCreateName] = useState('')
  // Wizard (#179): name, then rule set (#291), then share
  const [createStep, setCreateStep] = useState<0 | 1 | 2>(0)
  const [createRules, setCreateRules] = useState<RuleSet>('CLASSIC')
  const [createPublic, setCreatePublic] = useState(false)
  const [created, setCreated] = useState<League | null>(null)
  const [shareNote, setShareNote] = useState<string | null>(null)
  const wizardRef = useRef<HTMLDivElement>(null)
  // Moving between steps removes the focused button; put focus on the new step's
  // first control so keyboard users stay inside the dialog.
  useEffect(() => {
    if (!createModalOpen || createStep === 0) return
    const first = wizardRef.current?.querySelector<HTMLElement>(
      createStep === 1 ? 'input[type="radio"]:checked' : '[data-autofocus]',
    )
    first?.focus()
  }, [createStep, createModalOpen])
  const [createError, setCreateError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  // Joining via browse
  const [joiningId, setJoiningId] = useState<string | null>(null)

  async function fetchLeagues() {
    // Overlapping refetches (e.g. after join + create) must apply in order.
    const seq = ++fetchSeq.current
    setLoading(true)
    // "My Leagues" and "Browse" are different lists with independent failures:
    // /leagues returns public leagues only, /leagues/mine the caller's own.
    const [mineResult, browseResult] = await Promise.allSettled([
      leaguesApi.getMyLeagues(),
      leaguesApi.getLeagues(),
    ])
    if (seq !== fetchSeq.current) return

    const mine = mineResult.status === 'fulfilled' ? mineResult.value : []
    setMyLeagues(mine)
    setMineError(mineResult.status === 'rejected' ? errorMessage(mineResult.reason) : null)

    const mineIds = new Set(mine.map((l) => l.id))
    // Browse offers only leagues the user can still join.
    setPublicLeagues(browseResult.status === 'fulfilled' ? browseResult.value.filter((l) => !mineIds.has(l.id)) : [])
    setBrowseError(browseResult.status === 'rejected' ? errorMessage(browseResult.reason) : null)
    setLoading(false)

    // Place and points; without them the list still works.
    const places = await scoringApi.getMyLeagueTotals().catch(() => [])
    if (seq === fetchSeq.current) setTotals(new Map(places.map((p) => [p.leagueId, p])))
  }

  useEffect(() => {
    void fetchLeagues()
  }, [user])

  async function handleJoinByCode() {
    const code = joinCode.trim()
    if (!code) {
      setJoinError(t('leagues.joinCodeRequired'))
      return
    }
    setJoining(true)
    setJoinError(null)
    try {
      await leaguesApi.joinByCode(code)
      setJoinModalOpen(false)
      setJoinCode('')
      setActiveTab('mine')
      void fetchLeagues()
    } catch (err: unknown) {
      setJoinError(errorMessage(err, {
        404: t('leagues.joinCodeNotFound'),
        409: t('leagues.alreadyInLeague'),
        422: t('leagues.joinCodeInvalid'),
      }))
    } finally {
      setJoining(false)
    }
  }

  async function handleJoinLeague(league: League) {
    setJoiningId(league.id)
    setActionError(null)
    try {
      await leaguesApi.joinLeague(league.id, league.inviteCode)
      void fetchLeagues()
    } catch (err: unknown) {
      setActionError(t('leagues.joinError', { name: league.name, reason: errorMessage(err, { 409: t('leagues.alreadyMember') }) }))
    } finally {
      setJoiningId(null)
    }
  }

  async function handleCreate() {
    if (!createName.trim()) {
      setCreateError(t('leagues.nameRequired'))
      return
    }
    setCreating(true)
    setCreateError(null)
    try {
      const league = await leaguesApi.createLeague({
        name: createName.trim(),
        visibility: createPublic ? 'PUBLIC' : 'PRIVATE',
        rules: createRules,
      })
      setCreated(league)
      setCreateStep(2)
      void fetchLeagues()
    } catch (err: unknown) {
      const status = httpStatus(err)
      if (status === 409 || status === 400) setCreateStep(0)
      setCreateError(errorMessage(err, { 409: t('leagues.nameTaken') }))
    } finally {
      setCreating(false)
    }
  }

  function closeCreate() {
    setCreateModalOpen(false)
    setCreateStep(0)
    setCreateName('')
    setCreateRules('CLASSIC')
    setCreatePublic(false)
    setCreated(null)
    setShareNote(null)
    setCreateError(null)
  }

  async function handleShareCreated() {
    if (!created) return
    const url = inviteUrl(created)
    if (!url) return
    try {
      const result = await shareInvite(url, created.name)
      if (result === 'copied') setShareNote(t('leagues.inviteCopied'))
    } catch {
      setShareNote(t('leagues.copyLink', { url }))
    }
  }

  const actionsBelow = !loading && myLeagues.length > 0
  const actions = (
    <>
      <Button variant="secondary" size="sm" onClick={() => setJoinModalOpen(true)}>
        {t('leagues.joinByCode')}
      </Button>
      <Button variant="primary" size="sm" onClick={() => setCreateModalOpen(true)}>
        {t('leagues.create')}
      </Button>
    </>
  )

  return (
    <div className="mx-auto max-w-5xl px-4 py-4 lg:py-8">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-[28px] font-semibold leading-tight text-text-primary lg:text-[32px]">{t('leagues.pageTitle')}</h1>
        {/* On phones they are below the list, except while there are no leagues. */}
        <div className={cn('flex gap-2', actionsBelow && 'hidden sm:flex')}>{actions}</div>
      </div>

      {/* Tabs */}
      <div className="mb-5">
        <Segmented
          label={t('leagues.pageTitle')}
          options={[{ value: 'mine', label: t('leagues.tabMine') }, { value: 'browse', label: t('leagues.tabBrowse') }]}
          value={activeTab}
          onChange={(tab) => { setActiveTab(tab); setActionError(null) }}
        />
      </div>

      {actionError && (
        <div role="alert" className="mb-4 rounded-md border border-danger/40 bg-brand-tint px-4 py-3 text-sm text-danger">
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader size="lg" label={t('leagues.loading')} />
        </div>
      ) : activeTab === 'mine' && mineError ? (
        <Card>
          <ErrorState message={t('leagues.mineError', { reason: mineError })} onRetry={() => void fetchLeagues()} />
        </Card>
      ) : activeTab === 'browse' && browseError ? (
        <Card>
          <ErrorState message={t('leagues.browseError', { reason: browseError })} onRetry={() => void fetchLeagues()} />
        </Card>
      ) : activeTab === 'mine' ? (
        /* My Leagues */
        <div className="space-y-3">
          {myLeagues.length === 0 ? (
            <Card>
              <EmptyState
                title={t('leagues.mineEmptyTitle')}
                description={t('leagues.mineEmptyBody')}
                action={
                  <Button variant="secondary" size="sm" onClick={() => setActiveTab('browse')}>
                    {t('leagues.browse')}
                  </Button>
                }
              />
            </Card>
          ) : (
            myLeagues.map((league) => (
              <MyLeagueCard key={league.id} league={league} total={totals.get(league.id) ?? null} />
            ))
          )}
        </div>
      ) : (
        /* Browse public leagues */
        <div className="space-y-3">
          {publicLeagues.length === 0 ? (
            <Card>
              <EmptyState
                title={t('leagues.browseEmptyTitle')}
                description={t('leagues.browseEmptyBody')}
                action={
                  <Button variant="primary" size="sm" onClick={() => setCreateModalOpen(true)}>
                    {t('leagues.create')}
                  </Button>
                }
              />
            </Card>
          ) : (
            publicLeagues.map((league) => (
              <PublicLeagueCard
                key={league.id}
                league={league}
                onJoin={(l) => void handleJoinLeague(l)}
                joining={joiningId === league.id}
              />
            ))
          )}
        </div>
      )}

      {actionsBelow && <div className="mt-5 flex flex-wrap gap-2 sm:hidden">{actions}</div>}

      {/* Join by code modal */}
      <Modal
        open={joinModalOpen}
        onClose={() => {
          setJoinModalOpen(false)
          setJoinCode('')
          setJoinError(null)
        }}
        title={t('leagues.joinTitle')}
        size="sm"
      >
        <div className="space-y-4">
          {joinError && (
            <div className="rounded-md border border-danger/40 bg-brand-tint px-4 py-2 text-sm text-danger" role="alert">
              {joinError}
            </div>
          )}
          <Input
            label={t('leagues.inviteCode')}
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder={t('leagues.inviteCodePlaceholder')}
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setJoinModalOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="primary" size="sm" loading={joining} onClick={() => void handleJoinByCode()}>
              {t('leagues.join')}
            </Button>
          </div>
        </div>
      </Modal>

      {/* Create league wizard */}
      <Modal
        open={createModalOpen}
        onClose={closeCreate}
        title={createStep === 2 ? t('leagues.createdTitle') : t('leagues.createTitle', { step: createStep + 1, steps: 2 })}
        size="md"
      >
        <div className="space-y-4" ref={wizardRef}>
          {createError && (
            <div className="rounded-md border border-danger/40 bg-brand-tint px-4 py-2 text-sm text-danger" role="alert">
              {createError}
            </div>
          )}

          {createStep === 0 && (
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault()
                if (createName.trim().length < 3) {
                  setCreateError(t('leagues.nameTooShort'))
                  return
                }
                setCreateError(null)
                setCreateStep(1)
              }}
            >
              <Input
                label={t('leagues.nameLabel')}
                value={createName}
                onChange={(e) => setCreateName(e.target.value)}
                placeholder={t('leagues.namePlaceholder')}
                required
                autoFocus
                maxLength={100}
              />
              <div className="flex justify-end gap-2 pt-2">
                <Button type="button" variant="secondary" size="sm" onClick={closeCreate}>
                  {t('common.cancel')}
                </Button>
                <Button type="submit" size="sm">
                  {t('common.next')}
                </Button>
              </div>
            </form>
          )}

          {createStep === 1 && (
            <div className="space-y-5">
              <fieldset aria-describedby="rules-hint">
                <legend className="text-sm font-medium text-text-primary">{t('leagues.rulesLegend')}</legend>
                <p id="rules-hint" className="mt-1 text-xs text-text-secondary">{t('leagues.rulesHint')}</p>
                <div className="mt-3 grid gap-2 sm:grid-cols-2">
                  {RULE_SETS.map((r) => (
                    <label
                      key={r.id}
                      className={cn(
                        'relative cursor-pointer rounded-md border px-3 py-2 pr-8 text-sm focus-within:ring-2 focus-within:ring-brand-fill',
                        createRules === r.id ? 'border-text-primary bg-surface-3 text-text-primary ring-1 ring-text-primary' : 'border-border text-text-secondary',
                      )}
                    >
                      <input
                        type="radio"
                        name="rules"
                        className="sr-only"
                        checked={createRules === r.id}
                        onChange={() => setCreateRules(r.id)}
                      />
                      {createRules === r.id && (
                        <span className="absolute right-2 top-2 text-text-primary" aria-hidden="true">
                          <Icon name="check" size={18} />
                        </span>
                      )}
                      <span className="font-semibold text-text-primary">{t(r.name)}</span>
                      <span className="mt-0.5 block text-xs">{t(r.summary)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={createPublic}
                  onChange={(e) => setCreatePublic(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-border accent-brand-fill"
                />
                <span className="text-sm text-text-primary">
                  {t('leagues.publicLabel')}
                  <span className="block text-xs text-text-secondary">
                    {createPublic ? t('leagues.publicHint') : t('leagues.privateHint')}
                  </span>
                </span>
              </label>
              <p className="text-xs text-text-secondary">{t('leagues.rulesLater')}</p>
              <div className="flex justify-between gap-2 pt-2">
                <Button variant="secondary" size="sm" onClick={() => setCreateStep(0)}>
                  {t('common.back')}
                </Button>
                <Button size="sm" loading={creating} onClick={() => void handleCreate()}>
                  {t('leagues.createSubmit')}
                </Button>
              </div>
            </div>
          )}

          {createStep === 2 && created && (
            <div className="space-y-4">
              <p className="text-sm text-text-secondary">
                {t('leagues.createdBody', { name: created.name })}
              </p>
              {inviteUrl(created) && (
                <p className="break-all rounded-md border border-border bg-surface-raised px-3 py-2 font-mono text-xs text-text-primary">
                  {inviteUrl(created)}
                </p>
              )}
              <p className="text-xs text-text-secondary" role="status" aria-live="polite">{shareNote}</p>
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => {
                    const id = created.id
                    closeCreate()
                    navigate(`/leagues/${id}`)
                  }}
                >
                  {t('leagues.goToLeague')}
                </Button>
                <Button size="sm" data-autofocus onClick={() => void handleShareCreated()}>
                  {t('leagues.shareInvite')}
                </Button>
              </div>
            </div>
          )}
        </div>
      </Modal>
    </div>
  )
}

export default LeaguesPage
