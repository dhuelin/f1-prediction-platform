import React, { useState } from 'react'
import type { Driver } from '@/api/types'
import { useT } from '@/i18n'
import { surname } from '@/lib/surname'
import { teamColor } from '@/lib/teamColor'
import { cn } from '@/lib/utils'

interface Props {
  /** In championship order. */
  drivers: Driver[]
  /** The drivers who race; the others wait behind a button. Null shows all. */
  mainCodes: Set<string> | null
  picks: string[]
  full: boolean
  onAdd: (id: string) => void
  onRemove: (index: number) => void
}

/** The drivers to pick from, three to a row: team colour, code, surname and, once picked, the place. */
export function DriverGrid({ drivers, mainCodes, picks, full, onAdd, onRemove }: Props) {
  const t = useT()
  const [showAll, setShowAll] = useState(false)
  /** Reserves that were picked: their tile stays, so taking one back doesn't lose the focus. */
  const [kept, setKept] = useState<string[]>([])
  const shown = showAll || !mainCodes ? drivers : drivers.filter((d) => mainCodes.has(d.code) || picks.includes(d.id) || kept.includes(d.id))
  const hidden = drivers.length - shown.length

  /** The button goes away, so focus moves to the first driver that wasn't there before. */
  function showMore(e: React.MouseEvent<HTMLButtonElement>) {
    const grid = e.currentTarget.parentElement
    const first = drivers.findIndex((d) => !shown.includes(d))
    setShowAll(true)
    requestAnimationFrame(() => (grid?.children[first] as HTMLElement | undefined)?.focus())
  }

  function remove(id: string, index: number) {
    setKept((prev) => (prev.includes(id) ? prev : [...prev, id]))
    onRemove(index)
  }

  return (
    <div className="grid grid-cols-3 gap-2">
      {drivers.length === 0 && <p className="col-span-full py-3 text-sm text-text-secondary">{t('predict.noDrivers')}</p>}
      {shown.map((d) => {
        const index = picks.indexOf(d.id)
        const picked = index >= 0
        return (
          <button
            key={d.id}
            type="button"
            onClick={() => (picked ? remove(d.id, index) : onAdd(d.id))}
            disabled={!picked && full}
            aria-pressed={picked}
            aria-label={picked
              ? t('predict.pickedLabel', { name: d.name, position: index + 1 })
              : full ? d.name : t('predict.pickLabel', { name: d.name, position: picks.length + 1 })}
            className={cn(
              'relative flex min-h-14 min-w-0 items-center overflow-hidden rounded-xl border py-1 pl-3.5 pr-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill',
              picked
                ? 'border-text-primary bg-surface-3'
                : 'border-border bg-surface hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-40',
            )}
          >
            <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: teamColor(d.team) }} />
            <span className="min-w-0 flex-1">
              <span className="block font-display text-[19px] font-bold leading-[22px] tracking-wide text-text-primary">{d.code}</span>
              <span className="block truncate text-[13px] leading-4 text-text-secondary">{surname(d.name)}</span>
            </span>
            {picked && <span className="shrink-0 font-display text-[26px] font-bold leading-none tabular-nums text-text-primary">{index + 1}</span>}
          </button>
        )
      })}
      {hidden > 0 && (
        <button type="button" className="col-span-full min-h-11 justify-self-start text-sm text-text-secondary underline underline-offset-2" onClick={showMore}>
          {t('predict.moreDrivers', { count: hidden })}
        </button>
      )}
    </div>
  )
}
