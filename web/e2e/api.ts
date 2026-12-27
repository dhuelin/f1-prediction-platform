import type { Page } from '@playwright/test'

/** A signed-in player in race week of the opener, a sprint weekend. */
export const NOW = '2027-03-10T10:00:00Z'

const NAMES = [
  'Max Verstappen', 'Lando Norris', 'Charles Leclerc', 'Oscar Piastri', 'George Russell', 'Lewis Hamilton',
  'Carlos Sainz', 'Alexander Albon', 'Fernando Alonso', 'Pierre Gasly', 'Andrea Kimi Antonelli', 'Nico Hülkenberg',
]
const drivers = NAMES.map((name, i) => {
  const code = name.split(' ').pop()!.slice(0, 3).toUpperCase()
  return { id: code, code, name, team: 'Team', number: i + 1, nationality: '', season: 2027 }
})

const race = {
  id: '2027-01', season: 2027, round: 1, name: 'Bahrain Grand Prix', circuitName: 'Bahrain International Circuit',
  country: 'Bahrain', city: 'Sakhir', status: 'upcoming', sprintWeekend: true,
  sprintLockDateTime: '2027-03-12T15:30:00Z', sprintDateTime: '2027-03-13T12:00:00Z',
  qualifyingDateTime: '2027-03-13T16:00:00Z', raceDateTime: '2027-03-14T15:00:00Z',
}

const league = {
  id: 'l1', name: 'The Extraordinarily Long Sunday Lunch League', visibility: 'PRIVATE', inviteCode: 'ABCDEF1234',
  adminUserId: 'u1', memberCount: 1, founding: true, global: false,
}

const config = {
  id: 'c1', effectiveFromSeason: 2027, effectiveFromRace: 1, predictionDepth: 10, exactPositionPoints: 10,
  offsetTiers: '[{"offset":1,"points":7},{"offset":2,"points":2}]', inRangePoints: 1, betMultiplier: 2,
  activeBets: '{}', sprintScoringEnabled: true, maxStakePerBet: null, seasonPicksEnabled: true, seasonPickPoints: 50,
}

const seasonPicks = {
  season: 2027, drivers: [], constructors: [], lockedAt: race.qualifyingDateTime, locked: false, updatedAt: null,
  driverOptions: drivers.map(({ code, name, team }) => ({ code, name, team })), constructorOptions: ['Team', 'Other Team'],
  lineupSeason: 2027,
}

type Saved = { sessionType: string; rankedDriverCodes: string[] }

/** Answers every call to the API: null is a 404, and a call that is not listed counts as an error. */
export async function fakeApi(page: Page, errors: string[]) {
  const saved: Saved[] = []
  const get = (path: string, session: string | null): unknown => {
    const prediction = saved.find((p) => p.sessionType === (session ?? 'RACE'))
    switch (path) {
      case '/auth/me': return { id: 'u1', email: 'anna@example.com', username: 'anna', emailVerified: true, usernameChosen: true, createdAt: '2026-12-01T00:00:00Z' }
      case '/f1/drivers': return drivers
      case '/f1/calendar/current': case '/f1/calendar/2027': return { season: 2027, races: [race] }
      case '/f1/races/next': return race
      case '/f1/standings/drivers': return { season: 2027, drivers: [] }
      case '/leagues': case '/leagues/mine': return [league]
      case '/leagues/l1': return league
      case '/leagues/l1/config': return config
      case '/leagues/l1/members': return [{ userId: 'u1', username: 'anna', isAdmin: true, joinedAt: '2026-12-01T00:00:00Z' }]
      case '/scores/leagues/l1/standings': return [{ userId: 'u1', totalPoints: 0, rank: 1, seasonPoints: 0, lastRoundPoints: null, rankChange: null }]
      case '/predictions/season/current': return seasonPicks
      case '/predictions/2027-01': return prediction ? { id: 'p1', userId: 'u1', raceId: race.id, locked: false, ...prediction } : null
      case '/predictions/2027-01/bets': case '/scores/me/races': return []
      case '/scores/balance/u1/leagues/l1': return 0
      case '/notifications/preferences': return { predictionReminder: true, raceStart: true, resultsPublished: true, scoreAmended: true }
      case '/f1/calendar/2026': case '/scores/me/last-round': return null
      default: return undefined
    }
  }

  await page.clock.install({ time: new Date(NOW) })
  await page.addInitScript(() => {
    localStorage.setItem('f1_access_token', 'a')
    localStorage.setItem('f1_refresh_token', 'r')
    localStorage.setItem('f1_auth', JSON.stringify({
      state: { user: { id: 'u1', email: 'anna@example.com', displayName: 'anna' }, isAuthenticated: true }, version: 0,
    }))
  })
  await page.route('http://api.test/**', async (route) => {
    const request = route.request()
    const url = new URL(request.url())
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }
    if (request.method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    if (request.method() !== 'GET') {
      if (url.pathname !== '/predictions/2027-01') return route.fulfill({ json: [], headers })
      const body = request.postDataJSON() as Saved
      saved.push({ ...body, sessionType: body.sessionType ?? 'RACE' })
    }
    const answer = get(url.pathname, url.searchParams.get('sessionType') ?? saved[saved.length - 1]?.sessionType ?? null)
    if (answer === undefined) errors.push(`The fake API has no answer for ${url.pathname}`)
    return route.fulfill(answer == null ? { status: 404, json: {}, headers } : { json: answer, headers })
  })
  return saved
}
