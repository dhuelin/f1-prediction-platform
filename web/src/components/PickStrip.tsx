import { Icon } from '@/components/ui/Icon'
import { useT } from '@/i18n'
import { cn } from '@/lib/utils'

interface Props {
  /** Drivers in order, first place first. */
  codes: string[]
  /** Cells to draw; the ones without a driver stay empty. */
  length?: number
  /** Where each driver finished: colours the cells and adds the place under the code. */
  positionOf?: Map<string, number>
  /** The place above the code. */
  numbered?: boolean
  /** On a tinted row, where the usual cell colour would disappear. */
  tinted?: boolean
  /** A bar in this colour along the bottom of a cell. */
  colorOf?: (code: string) => string
}

/**
 * A ranking as one row of small cells, like a timing screen: ten to a row, so the same
 * place sits in the same column in every strip on the page. Decorative for screen
 * readers: whoever draws it says the picks in words.
 */
export function PickStrip({ codes, length = codes.length, positionOf, numbered = false, tinted = false, colorOf }: Props) {
  const t = useT()
  const cells = Array.from({ length: Math.max(length, codes.length) }, (_, i) => codes[i] ?? null)
  return (
    <div aria-hidden="true" className="grid grid-cols-10 gap-[3px] font-display font-semibold tabular-nums sm:gap-1.5">
      {cells.map((code, i) => {
        const actual = code ? positionOf?.get(code) : undefined
        const exact = actual === i + 1
        const close = actual !== undefined && Math.abs(actual - (i + 1)) === 1
        const tone = exact ? 'text-success' : close ? 'text-warning' : 'text-text-muted'
        return (
          <span
            key={i}
            className={cn(
              'relative flex min-h-10 min-w-0 flex-col items-center justify-center overflow-hidden rounded-md border py-0.5',
              exact ? 'border-success bg-success-tint' : close ? 'border-transparent bg-warning-tint'
                : code ? cn('border-transparent', tinted ? 'bg-surface' : 'bg-surface-3') : 'border-border',
            )}
          >
            {numbered && <span className="text-xs leading-[15px] text-text-muted">{i + 1}</span>}
            {(code || !numbered) && (
              <span className={cn('text-[15px] leading-[18px]', exact || close || !code ? tone : 'text-text-primary')}>{code ?? i + 1}</span>
            )}
            {positionOf && code && (exact
              ? <Icon name="check" size={13} className="my-px text-success" />
              : <span className={cn('text-xs leading-[15px]', tone)}>{actual ? t('predict.position', { position: actual }) : t('common.none')}</span>)}
            {colorOf && code && <span className="absolute inset-x-0 bottom-0 h-1" style={{ backgroundColor: colorOf(code) }} />}
          </span>
        )
      })}
    </div>
  )
}
