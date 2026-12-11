/** Trademark disclaimer for an unofficial fan app (wording from formula1.com/en/toolbar/guidelines.html). */
export const DISCLAIMER_TEXT =
  'Pitwall Guru is unofficial and is not associated in any way with the Formula 1 companies.'

export function Disclaimer({ className = '' }: { className?: string }) {
  return <p className={`text-xs text-text-secondary ${className}`}>{DISCLAIMER_TEXT}</p>
}
