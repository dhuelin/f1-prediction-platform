// Same as web/src/lib/standing.ts; keep the two in step.
import type { Standing } from '@/api/types'

/** 1 → "1st", 2 → "2nd", 11 → "11th", 22 → "22nd". */
export function ordinal(n: number): string {
  const mod100 = n % 100
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`
  switch (n % 10) {
    case 1: return `${n}st`
    case 2: return `${n}nd`
    case 3: return `${n}rd`
    default: return `${n}th`
  }
}

const pts = (n: number) => (n === 1 ? '1 pt' : `${n} pts`)

/**
 * "2nd of 6 · 14 pts behind Sophie", "1st of 6 · 5 pts ahead of Max" or
 * "Joint 1st of 6". Null when the user has no standing in the league yet.
 *
 * `memberCount` is the roster size: standings only list members who have
 * scored, so it can be shorter than the league.
 */
export function rankSummary(
  standings: Standing[],
  userId: string,
  memberCount: number,
  nameOf: (userId: string) => string | undefined,
): string | null {
  const me = standings.find((s) => s.userId === userId)
  if (!me) return null
  const of = Math.max(memberCount, standings.length)
  const place = `${ordinal(me.rank)} of ${of}`

  const sorted = [...standings].sort((a, b) => b.totalPoints - a.totalPoints)
  const tied = sorted.filter((s) => s.userId !== userId && s.totalPoints === me.totalPoints)
  if (tied.length > 0) return `Joint ${place}`

  const ahead = sorted.filter((s) => s.totalPoints > me.totalPoints)
  if (ahead.length > 0) {
    // The nearest rival above: fewest points among those ahead.
    const rival = ahead[ahead.length - 1]
    const name = nameOf(rival.userId)
    const gap = rival.totalPoints - me.totalPoints
    return `${place} · ${pts(gap)} behind ${name ?? `${ordinal(rival.rank)} place`}`
  }

  const behind = sorted.find((s) => s.totalPoints < me.totalPoints)
  if (behind) {
    const name = nameOf(behind.userId)
    const gap = me.totalPoints - behind.totalPoints
    return `${place} · ${pts(gap)} ahead of ${name ?? `${ordinal(behind.rank)} place`}`
  }
  return place
}
