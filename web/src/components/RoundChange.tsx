import { Icon } from '@/components/ui/Icon'
import { useT } from '@/i18n'
import type { Standing } from '@/api/types'
import { cn } from '@/lib/utils'

/** Places gained or lost in the last scored round (#353). Nothing when the place didn't change. */
export function PlacesMoved({ change, className }: { change: number | null | undefined; className?: string }) {
  const t = useT()
  if (!change) return null
  const up = change > 0
  const places = Math.abs(change)
  return (
    <span className={cn('inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums', up ? 'text-success' : 'text-text-muted', className)}>
      <Icon name={up ? 'arrowUp' : 'arrowDown'} size={12} />
      <span aria-hidden="true">{places}</span>
      <span className="sr-only">{t(up ? 'league.placesUp' : 'league.placesDown', { places })}</span>
    </span>
  )
}

/** "+12 last round"; lost bets can make a round negative. Nothing when the player has no score in it. */
export function LastRoundPoints({ points, className }: { points: Standing['lastRoundPoints']; className?: string }) {
  const t = useT()
  if (points == null) return null
  return (
    <span className={cn('whitespace-nowrap', className)}>
      <span aria-hidden="true">{t(points < 0 ? 'league.roundLoss' : 'league.roundGain', { points: Math.abs(points) })}</span>
      <span className="sr-only">{t('league.roundGainA11y', { points })}</span>
    </span>
  )
}
