/** Required by Formula 1's brand guidelines for unofficial fan products. */
export const DISCLAIMER_TEXT =
  'Pitwall Guru is unofficial and is not associated in any way with the Formula 1 companies.'

export function Disclaimer({ className = '' }: { className?: string }) {
  return <p className={`text-xs text-text-secondary ${className}`}>{DISCLAIMER_TEXT}</p>
}
