import { useEffect, useRef, useState } from 'react'
import { usePageTitle } from '@/lib/usePageTitle'
import { Link } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { Badge } from '@/components/ui/Badge'
import { Input } from '@/components/ui/Input'
import { Card } from '@/components/ui/Card'
import { Modal } from '@/components/ui/Modal'
import { Loader } from '@/components/ui/Loader'
import { EmptyState, ErrorState } from '@/components/ui/StateMessage'
import { errorMessage } from '@/lib/errors'
import { useAuthStore } from '@/store/authStore'
import * as leaguesApi from '@/api/leagues'
import * as scoringApi from '@/api/scoring'
import type { League } from '@/api/types'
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
              ? 'bg-f1-red text-white'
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
  return (
    <div className="flex items-center justify-between rounded-lg border border-border bg-surface px-5 py-4 transition-colors hover:bg-surface-raised">
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <Link
            to={`/leagues/${league.id}`}
            className="font-semibold text-text-primary hover:text-f1-red transition-colors truncate"
          >
            {league.name}
          </Link>
          {league.founding && <Badge variant="primary" size="sm">Founding league</Badge>}
        </div>
        <p className="mt-0.5 text-sm text-text-muted">
          {league.memberCount} member{league.memberCount !== 1 ? 's' : ''}
          {league.visibility === 'PRIVATE' && ' · Private'}
        </p>
      </div>

      <div className="flex items-center gap-3 ml-4 flex-shrink-0">
        {isMyLeague && balance !== null && (
          <span className="text-sm font-semibold text-f1-red">{balance} pts</span>
        )}
        {!isMyLeague && onJoin && (
          <Button
            variant="secondary"
            size="sm"
            loading={joining}
            onClick={() => onJoin(league)}
          >
            Join
          </Button>
        )}
        {isMyLeague && (
          <Link to={`/leagues/${league.id}`}>
            <Button variant="ghost" size="sm">View</Button>
          </Link>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// LeaguesPage
// ---------------------------------------------------------------------------
export function LeaguesPage() {
  usePageTitle('Leagues')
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
  const [createDesc, setCreateDesc] = useState('')
  const [createPublic, setCreatePublic] = useState(true)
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
      setJoinError('Please enter an invite code.')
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
        404: 'No league has that invite code.',
        409: 'You’re already in this league.',
        422: 'That invite code isn’t valid.',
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
      setActionError(`Couldn’t join ${league.name}. ${errorMessage(err, { 409: 'You’re already a member.' })}`)
    } finally {
      setJoiningId(null)
    }
  }

  async function handleCreate() {
    if (!createName.trim()) {
      setCreateError('League name is required.')
      return
    }
    setCreating(true)
    setCreateError(null)
    try {
      await leaguesApi.createLeague({
        name: createName.trim(),
        visibility: createPublic ? 'PUBLIC' : 'PRIVATE',
      })
      setCreateModalOpen(false)
      setCreateName('')
      setCreateDesc('')
      setCreatePublic(true)
      void fetchLeagues()
    } catch (err: unknown) {
      setCreateError(errorMessage(err, { 409: 'A league with that name already exists.' }))
    } finally {
      setCreating(false)
    }
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-text-primary">Leagues</h1>
        <div className="flex gap-2">
          <Button variant="secondary" size="sm" onClick={() => setJoinModalOpen(true)}>
            Join by code
          </Button>
          <Button variant="primary" size="sm" onClick={() => setCreateModalOpen(true)}>
            Create League
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-5">
        <Tabs tabs={['My Leagues', 'Browse']} active={activeTab} onChange={(i) => { setActiveTab(i); setActionError(null) }} />
      </div>

      {actionError && (
        <div role="alert" className="mb-4 rounded-md border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-400">
          {actionError}
        </div>
      )}

      {loading ? (
        <div className="flex justify-center py-12">
          <Loader size="lg" label="Loading leagues…" />
        </div>
      ) : activeTab === 0 && mineError ? (
        <Card>
          <ErrorState message={`Couldn’t load your leagues. ${mineError}`} onRetry={() => void fetchLeagues()} />
        </Card>
      ) : activeTab === 1 && browseError ? (
        <Card>
          <ErrorState message={`Couldn’t load public leagues. ${browseError}`} onRetry={() => void fetchLeagues()} />
        </Card>
      ) : activeTab === 0 ? (
        /* My Leagues */
        <div className="space-y-3">
          {myLeagues.length === 0 ? (
            <Card>
              <EmptyState
                title="You haven’t joined any leagues yet"
                description="Browse public leagues, join one with an invite code, or create your own."
                action={
                  <Button variant="primary" size="sm" onClick={() => setActiveTab(1)}>
                    Browse Leagues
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
                title="No public leagues to join"
                description="Create one and invite your friends."
                action={
                  <Button variant="primary" size="sm" onClick={() => setCreateModalOpen(true)}>
                    Create League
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
        title="Join League by Invite Code"
        size="sm"
      >
        <div className="space-y-4">
          {joinError && (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400" role="alert">
              {joinError}
            </div>
          )}
          <Input
            label="Invite Code"
            value={joinCode}
            onChange={(e) => setJoinCode(e.target.value)}
            placeholder="e.g. PUNDITS42"
            autoFocus
          />
          <div className="flex justify-end gap-2">
            <Button variant="secondary" size="sm" onClick={() => setJoinModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" loading={joining} onClick={() => void handleJoinByCode()}>
              Join
            </Button>
          </div>
        </div>
      </Modal>

      {/* Create league modal */}
      <Modal
        open={createModalOpen}
        onClose={() => {
          setCreateModalOpen(false)
          setCreateName('')
          setCreateDesc('')
          setCreatePublic(true)
          setCreateError(null)
        }}
        title="Create League"
        size="md"
      >
        <div className="space-y-4">
          {createError && (
            <div className="rounded-md border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-400" role="alert">
              {createError}
            </div>
          )}
          <Input
            label="League Name"
            value={createName}
            onChange={(e) => setCreateName(e.target.value)}
            placeholder="e.g. Paddock Pundits"
            required
            autoFocus
          />
          <Input
            label="Description (optional)"
            value={createDesc}
            onChange={(e) => setCreateDesc(e.target.value)}
            placeholder="A short description…"
          />
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={createPublic}
                onChange={(e) => setCreatePublic(e.target.checked)}
                className="h-4 w-4 rounded border-border accent-f1-red"
              />
              <span className="text-sm font-medium text-text-primary">Public league</span>
            </label>
            <span className="text-xs text-text-muted">
              {createPublic ? 'Visible in Browse' : 'Invite-only'}
            </span>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="secondary" size="sm" onClick={() => setCreateModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" loading={creating} onClick={() => void handleCreate()}>
              Create
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  )
}

export default LeaguesPage
