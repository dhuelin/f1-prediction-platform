/**
 * A colour per team for the 4 px bar on driver rows. It is a visual key only:
 * no team name or logo is shown. Matching is by keyword on the constructor
 * name the data source sends; unknown teams get a neutral grey. None of these
 * is the brand red (#E8002D).
 */
const TEAM_COLORS: Array<[keyword: string, color: string]> = [
  ['mclaren', '#FF8000'],
  ['ferrari', '#C4161C'],
  ['mercedes', '#27F4D2'],
  ['red bull', '#3671C6'],
  ['aston', '#229971'],
  ['alpine', '#FF87BC'],
  ['williams', '#64C4FF'],
  ['haas', '#B6BABD'],
  ['audi', '#9B9B9B'],
  ['sauber', '#52E252'],
  ['cadillac', '#D4AF37'],
  ['racing bulls', '#6692FF'],
  ['rb', '#6692FF'],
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
