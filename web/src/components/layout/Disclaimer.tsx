/** Trademark disclaimer for an unofficial fan app (wording from formula1.com/en/toolbar/guidelines.html). */
export const DISCLAIMER_TEXT =
  'Pitwall Guru is unofficial and is not associated in any way with the Formula 1 companies. F1, FORMULA ONE, FORMULA 1, FIA FORMULA ONE WORLD CHAMPIONSHIP, GRAND PRIX and related marks are trade marks of Formula One Licensing B.V.'

export function Disclaimer({ className = '' }: { className?: string }) {
  return <p className={`text-xs text-text-muted ${className}`}>{DISCLAIMER_TEXT}</p>
}
