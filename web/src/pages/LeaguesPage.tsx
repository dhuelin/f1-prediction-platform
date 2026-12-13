import { useEffect, useRef, useState } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { Link, useNavigate } from 'react-router-dom'
import { inviteUrl, shareInvite } from '@/lib/invite'
import { Button, LinkButton } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { Card } from '@/components/ui/Card'
import { Modal } from '@/components/ui/Modal'
import { Icon } from '@/components/ui/Icon'
import { Loader } from '@/components/ui/Loader'
import { EmptyState, ErrorState } from '@/components/ui/StateMessage'
import { errorMessage, httpStatus } from '@/lib/errors'
import { useAuthStore } from '@/store/authStore'
import * as leaguesApi from '@/api/leagues'
import * as scoringApi from '@/api/scoring'
import type { League, RuleSet } from '@/api/types'
import { useT, type MessageId } from '@/i18n'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Tab component
// ---------------------------------------------------------------------------
function Tabs({
  tabs,
  active,
  onChange,
}: {
  tabs: string[]
  active: number
  onChange: (i: number) => void
}) {
  return (
    <div className="flex gap-1 rounded-lg border border-border bg-surface p-1 w-fit">
      {tabs.map((tab, i) => (
        <button
          key={tab}
          type="button"
          onClick={() => onChange(i)}
          className={cn(
            'rounded-md px-4 py-1.5 text-sm font-medium transition-colors',
            active === i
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
// League card
// ---------------------------------------------------------------------------
interface LeagueCardProps {
  league: League
  /** Points total in this league — the API returns a bare number. */
  balance: number | null
  isMyLeague: boolean
  onJoin?: (league: League) => void
  joining?: boolean
}

function LeagueCard({ league, balance, isMyLeague, onJoin, joining }: LeagueCardProps) {
  const t = useT()
  return (
    <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-5 py-4 transition-colors hover:bg-surface-raised">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to={`/leagues/${league.id}`}
            className="font-semibold text-text-primary hover:text-brand transition-colors truncate"
          >
            {league.name}
          </Link>
          {league.global && <Badge variant="default" size="sm">{t('leagues.global')}</Badge>}
          {league.founding && <Badge variant="primary" size="sm">{t('leagues.founding')}</Badge>}
        </div>
        <p className="mt-0.5 text-sm text-text-muted">
          {t(league.visibility === 'PRIVATE' ? 'leagues.membersPrivate' : 'leagues.members', { count: league.memberCount })}
        </p>
      </div>

      <div className="flex items-center gap-3 ml-4 flex-shrink-0">
        {isMyLeague && balance !== null && (
          <span className="text-sm font-semibold text-brand">{t('leagues.pts', { points: balance })}</span>
        )}
        {!isMyLeague && onJoin && (
          <Button
            variant="secondary"
            size="sm"
            loading={joining}
            onClick={() => onJoin(league)}
          >
            {t('leagues.join')}
          </Button>
        )}
        {isMyLeague && (
          <LinkButton to={`/leagues/${league.id}`} variant="ghost" size="sm">{t('leagues.view')}</LinkButton>
        )}
      </div>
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

  const [activeTab, setActiveTab] = useState(0)
  const [myLeagues, setMyLeagues] = useState<League[]>([])
  const [publicLeagues, setPublicLeagues] = useState<League[]>([])
  const [balances, setBalances] = useState<Map<string, number>>(new Map())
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

    if (user && mine.length > 0) {
      const entries = await Promise.allSettled(
        mine.map((l) => scoringApi.getBalance(user.id, l.id)),
      )
      if (seq !== fetchSeq.current) return
      const map = new Map<string, number>()
      entries.forEach((res, i) => {
        if (res.status === 'fulfilled') map.set(mine[i].id, res.value)
      })
      setBalances(map)
    }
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
      setActiveTab(0)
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

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-text-primary">{t('leagues.pageTitle')}</h1>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setJoinModalOpen(true)}>
            {t('leagues.joinByCode')}
          </Button>
          <Button variant="primary" size="sm" onClick={() => setCreateModalOpen(true)}>
            {t('leagues.create')}
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-5">
        <Tabs tabs={[t('leagues.tabMine'), t('leagues.tabBrowse')]} active={activeTab} onChange={(i) => { setActiveTab(i); setActionError(null) }} />
      </div>

      {actionError && (
        <div role="alert" className="mb-4 rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-danger">
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader size="lg" label={t('leagues.loading')} />
        </div>
      ) : activeTab === 0 && mineError ? (
        <Card>
          <ErrorState message={t('leagues.mineError', { reason: mineError })} onRetry={() => void fetchLeagues()} />
        </Card>
      ) : activeTab === 1 && browseError ? (
        <Card>
          <ErrorState message={t('leagues.browseError', { reason: browseError })} onRetry={() => void fetchLeagues()} />
        </Card>
      ) : activeTab === 0 ? (
        /* My Leagues */
        <div className="space-y-3">
          {myLeagues.length === 0 ? (
            <Card>
              <EmptyState
                title={t('leagues.mineEmptyTitle')}
                description={t('leagues.mineEmptyBody')}
                action={
                  <Button variant="primary" size="sm" onClick={() => setActiveTab(1)}>
                    {t('leagues.browse')}
                  </Button>
                }
              />
            </Card>
          ) : (
            myLeagues.map((league) => (
              <LeagueCard
                key={league.id}
                league={league}
                balance={balances.get(league.id) ?? null}
                isMyLeague
              />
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
              <LeagueCard
                key={league.id}
                league={league}
                balance={null}
                isMyLeague={false}
                onJoin={handleJoinLeague}
                joining={joiningId === league.id}
              />
            ))
          )}
        </div>
      )}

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
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-danger" role="alert">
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
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-danger" role="alert">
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
                        createRules === r.id ? 'border-2 border-brand-fill bg-brand-fill/5 text-text-primary' : 'border-border text-text-secondary',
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
                        <span className="absolute right-2 top-2 text-brand" aria-hidden="true">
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
