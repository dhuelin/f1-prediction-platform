/**
 * A colour per team for the 4 px bar on driver tiles and rows (same list as web/src/lib/teamColor.ts). It is a visual key only:
 * no team name or logo is shown. Matching is by keyword on the constructor
 * name the data source sends; unknown teams get a neutral grey. None of these
 * is the brand red (#E8002D).
 */
// Chassis names first: a name like "Williams Mercedes" must match the team, not its engine.
const TEAM_COLORS: Array<[keyword: string, color: string]> = [
  ['mclaren', '#FF8000'],
  ['red bull', '#3671C6'],
  ['aston', '#229971'],
  ['alpine', '#FF87BC'],
  ['williams', '#64C4FF'],
  ['haas', '#B6BABD'],
  ['sauber', '#52E252'],
  ['cadillac', '#D4AF37'],
  ['racing bulls', '#6692FF'],
  ['rb', '#6692FF'],
  ['audi', '#7A5CFF'],
  ['mercedes', '#27F4D2'],
  // Yellow, not red: a red bar would read as the brand's own colour.
  ['ferrari', '#FFD800'],
]

export const NEUTRAL_TEAM_COLOR = '#6B7480'

export function teamColor(team: string | null | undefined): string {
  if (!team) return NEUTRAL_TEAM_COLOR
  const name = team.toLowerCase()
  const hit = TEAM_COLORS.find(([keyword]) =>
    keyword === 'rb' ? /\brb\b/.test(name) : name.includes(keyword),
  )
  return hit ? hit[1] : NEUTRAL_TEAM_COLOR
}
