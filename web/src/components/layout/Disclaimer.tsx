import { useT } from '@/i18n'

/** Trademark disclaimer for an unofficial fan app (wording from formula1.com/en/toolbar/guidelines.html). */
export function Disclaimer({ className = '' }: { className?: string }) {
  const t = useT()
  return <p className={`text-xs text-text-muted ${className}`}>{t('common.disclaimer')}</p>
}
