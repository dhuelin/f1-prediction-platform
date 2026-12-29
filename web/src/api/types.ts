// ============================================================
// Shared TypeScript interfaces for the Pitwall Guru
// ============================================================

// --- Auth ---

export interface User {
  id: string
  email: string
  displayName: string
}

export interface AuthResponse {
  accessToken: string
  refreshToken: string
  expiresIn: number
  /** Populated client-side by fetching /auth/me after token issuance */
  user: User
}

export interface RefreshTokenResponse {
  accessToken: string
  refreshToken: string
}

// --- Drivers ---

export interface Driver {
  id: string
  /** Full name, e.g. "Max Verstappen" */
  name: string
  /** 3-letter code, e.g. "VER" */
  code: string
  /** Constructor name, e.g. "Red Bull Racing" */
  team: string
  /** Permanent race number */
  number: number
  nationality: string
  /** The line-up they are from: last season's until the new one is published. */
  season: number
}

// --- Races & Calendar ---

export type RaceStatus = 'upcoming' | 'live' | 'finished' | 'cancelled'

export interface Race {
  id: string
  name: string
  circuitName: string
  country: string
  city: string
  /** ISO-8601 date string of race start */
  raceDateTime: string
  /** ISO-8601 date string — predictions lock at qualifying start; null while unknown */
  qualifyingDateTime: string | null
  round: number
  season: number
  status: RaceStatus
  /** Weekend with a sprint race (its own prediction, locking earlier). */
  sprintWeekend?: boolean
  /** When sprint predictions lock (sprint qualifying); only on sprint weekends. */
  sprintLockDateTime?: string | null
  /** Sprint start; only on sprint weekends, null while unknown. */
  sprintDateTime?: string | null
}

export interface RaceResult {
  raceId: string
  position: number
  /** Same value as driverCode — the API keys drivers by their 3-letter code. */
  driverId: string
  driverCode: string
  /** CLASSIFIED, DNF, DSQ or DNS; the last three can still have a position. */
  timeOrStatus: string
  fastestLap: boolean
}

export interface Calendar {
  season: number
  races: Race[]
}

// --- Predictions ---
// Mirrors PredictionResponse / BonusBetResponse. The previous shapes described a
// different design — a nested `topN.positions`, a `status` enum, a `leagueId` and
// an inline `bets` array — none of which the API returns.

export type SessionType = 'RACE' | 'SPRINT'

export type BetType = 'FASTEST_LAP' | 'DNF_DSQ_DNS' | 'SC_DEPLOYED' | 'SC_COUNT'

/** GET|POST|PUT /predictions/{raceId} */
export interface Prediction {
  id: string
  userId: string
  raceId: string
  sessionType: SessionType
  /** True once the qualifying deadline has passed; the prediction is read-only. */
  locked: boolean
  rankedDriverCodes: string[]
}

/** GET /predictions/mine: one of the user's predictions of a season (#410). */
export interface MyPrediction {
  raceId: string
  sessionType: SessionType
  rankedDriverCodes: string[]
  /** Picks that finished exactly where they were put; null while there is no result. */
  exact: number | null
}

/** GET /scores/me/leagues: the user's row in one league's table (#410). */
export interface MyLeagueTotal {
  leagueId: string
  totalPoints: number
  rank: number
  /** Rows in the table. */
  players: number
}

/** POST|PUT /predictions/{raceId} */
export interface SubmitPredictionRequest {
  rankedDriverCodes: string[]
  /** Defaults to RACE server-side. */
  sessionType?: SessionType
}

/** GET /predictions/{raceId}/bets, and the POST response. Bets are a separate call. */
export interface BonusBet {
  id: string
  betType: BetType
  stake: number
  /** Driver code, "true"/"false", or a count — depends on betType. */
  betValue: string
}

/** GET /f1/standings/drivers: drivers' order computed from stored results. */
export interface DriverStandings {
  season: number
  drivers: Array<{ position: number; driverCode: string; points: number; wins: number }>
}

/** One bet in PUT /predictions/{raceId}/bets (and the older POST). */
export interface SubmitBetRequest {
  betType: BetType
  stake: number
  betValue: string
}

// --- Leagues ---
// These mirror the API exactly. They previously described a different design
// entirely — League carried a nested `config` and `createdAt`, neither of which
// LeagueResponse returns, and LeagueConfig shared no field at all with
// ScoringConfigResponse. TypeScript could not catch that: the types were
// self-consistent, just not consistent with the server.

/** GET /leagues, GET /leagues/mine, GET /leagues/{id}, POST /leagues, POST /leagues/{id}/join */
export interface League {
  id: string
  name: string
  visibility: LeagueVisibility
  /** Private leagues only, and only returned to members; null otherwise. */
  inviteCode: string | null
  adminUserId: string
  memberCount: number
  /** Created before the 2027 opener: shows the "Founding league" badge. */
  founding: boolean
  /** The league every player is in; nobody administers it. */
  global?: boolean
}

export type LeagueVisibility = 'PUBLIC' | 'PRIVATE'

/** POST /leagues */
export interface CreateLeagueRequest {
  name: string
  visibility?: LeagueVisibility
  /** Positions each prediction is scored on (1-20); server default 10. */
  predictionDepth?: number
  /** false turns every bonus bet off; server default on. */
  bonusBets?: boolean
  /** Rule set (#291); when set it decides every rule and the two fields above are ignored. */
  rules?: RuleSet
}

/** Ready-made league rules picked when creating a league (#291). */
export type RuleSet = 'CLASSIC' | 'CASUAL' | 'EXPERT' | 'HIGH_STAKES'

/** GET /invites/{key}: public preview behind an invite link. */
export interface InvitePreview {
  leagueId: string
  name: string
  visibility: LeagueVisibility
  memberCount: number
}

/** POST /leagues/{id}/join */
export interface JoinLeagueRequest {
  inviteCode: string | null
}

/** GET /leagues/{id}/members */
export interface LeagueMember {
  userId: string
  username: string
  isAdmin: boolean
  joinedAt: string
}

/** GET|PUT /leagues/{id}/config — the league's scoring rules. */
export interface LeagueScoringConfig {
  id: string
  /** Season of the round this version starts at (#298). */
  effectiveFromSeason: number
  effectiveFromRace: number
  predictionDepth: number
  exactPositionPoints: number
  /** JSON string, e.g. '[{"offset":1,"points":7}]' */
  offsetTiers: string
  inRangePoints: number
  betMultiplier: number
  /** JSON string, e.g. '{"fastestLap":true,...}' */
  activeBets: string
  sprintScoringEnabled: boolean
  maxStakePerBet: number | null
  /** Season picks (#216) count in this league. */
  seasonPicksEnabled: boolean
  /** Points for each season pick in its exact place; half in the top 3 elsewhere. */
  seasonPickPoints: number
}

/** PUT /leagues/{id}/config — every field optional except the three the API requires. */
export interface UpdateScoringConfigRequest {
  predictionDepth: number
  exactPositionPoints: number
  inRangePoints: number
  offsetTiers?: string
  betMultiplier?: number
  activeBets?: string
  sprintScoringEnabled?: boolean
  maxStakePerBet?: number | null
  seasonPicksEnabled?: boolean
  seasonPickPoints?: number
}

// --- Standings & Scoring ---

/** One row of GET /scores/leagues/{id}/standings. */
export interface Standing {
  userId: string
  /** Includes seasonPoints. */
  totalPoints: number
  rank: number
  /** Points from season picks (#216), added after the last race; 0 before. */
  seasonPoints: number
  /** Points from the last scored round (race + sprint); null without a score in it (#353). */
  lastRoundPoints: number | null
  /** Places gained (+) or lost (−) in the last scored round; null when there is no earlier round. */
  rankChange: number | null
}

/** GET /predictions/season/current and GET|PUT /predictions/season/{season} (#216). */
export interface SeasonPicks {
  season: number
  /** Driver codes, champion first; empty before the first save. */
  drivers: string[]
  /** Constructor names, champion first; empty before the first save. */
  constructors: string[]
  /** The opener's first qualifying; null while the calendar isn't known. */
  lockedAt: string | null
  locked: boolean
  updatedAt: string | null
  driverOptions: { code: string; name: string; team: string }[]
  constructorOptions: string[]
  /** Whose line-up the options are: last season's until the new one is published. */
  lineupSeason: number
}

/** GET /scores/races/{raceId}/projected */
export interface ProjectedStanding {
  userId: string
  /** Username, for the live leaderboard. */
  username: string
  projectedRacePoints: number
  currentLeaguePoints: number
}

/**
 * GET /scores/me/races and /scores/races/{raceId}/me: the signed-in user's
 * points for one session of one race in one league.
 */
export interface MyRaceScore {
  raceId: string
  leagueId: string
  sessionType: 'RACE' | 'SPRINT'
  topNPoints: number
  bonusPoints: number
  totalPoints: number
  partialDistance: boolean
  cancelled: boolean
}

// --- Generic API wrappers ---

export interface ApiError {
  status: number
  code: string
  message: string
  timestamp: string
}

export interface PagedResponse<T> {
  content: T[]
  totalElements: number
  totalPages: number
  page: number
  size: number
}

/** GET /leagues/{id}/races/{raceId}/picks (#215): members' picks once the session has locked. */
export interface LeaguePicks {
  raceId: string
  session: SessionType
  lockedAt: string
  /** false until the session has been scored. */
  scored: boolean
  members: MemberPicks[]
}

export interface MemberPicks {
  userId: string
  username: string
  /** Empty = no prediction. */
  picks: string[]
  bets: { betType: BetType; betValue: string; stake: number }[]
  /** null until scored. */
  points: { topNPoints: number; bonusPoints: number; totalPoints: number } | null
}

/** GET /scores/me/last-round (#355): the last scored round next to the player's leagues. */
export interface RoundReport {
  raceId: string
  leagues: LeagueRound[]
  /** The pick that earned most; null without a scoring pick or a readable result. */
  bestPick: { sessionType: SessionType; driverCode: string; predictedPosition: number; finishPosition: number } | null
}

/** One league's round, race and sprint summed. */
export interface LeagueRound {
  leagueId: string
  /** The player's points and place in this round alone; null without a score. */
  points: number | null
  rank: number | null
  /** Another player has the same points. */
  tied: boolean
  /** Players with a score in this round. */
  players: number
  average: number
  best: number
}
