import { cn } from '@/lib/utils'

/** Pitwall Guru wordmark with the speed-line "P" mark. Source: public/favicon.svg. */
export function BrandLogo({ className, markSize = 28 }: { className?: string; markSize?: number }) {
  return (
    <span className={cn('inline-flex items-center gap-2 font-bold tracking-tight', className)}>
      <img src="/favicon.svg" alt="" width={markSize} height={markSize} className="rounded-md" />
      <span>
        Pitwall <span className="text-f1-red">Guru</span>
      </span>
    </span>
  )
}

/** Required on every surface that mentions the sport: we are not an official product. */
export const DISCLAIMER =
  'Pitwall Guru is an unofficial fan app and is not associated with the Formula 1 companies.'
