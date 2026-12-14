import clsx from 'clsx'

/**
 * Brand graphics. The files come from the owner's asset pack (docs/brand/);
 * nothing here is drawn in code.
 */

/** The "guru with headset" emblem on a transparent background. Decorative. */
export function Emblem({ size = 32, className }: { size?: number; className?: string }) {
  return <img src="/emblem.png" alt="" width={size} height={size} className={clsx('shrink-0', className)} />
}

export interface WordmarkProps {
  /** Rendered height in px; the width follows the artwork (about 5.3 : 1). */
  height?: number
  /** `auto` follows the theme; `onDark` is for `ink` surfaces. */
  tone?: 'auto' | 'onDark'
  className?: string
}

const RATIO_DARK = 2018 / 383
const RATIO_LIGHT = 2015 / 375

/** The "pitwall.guru" wordmark. Its alt text is the brand name. */
export function Wordmark({ height = 22, tone = 'auto', className }: WordmarkProps) {
  /* eslint-disable formatjs/no-literal-string-in-jsx -- brand name */
  const dark = (
    <img
      src="/wordmark-on-dark.png"
      alt="Pitwall Guru"
      height={height}
      width={Math.round(height * RATIO_DARK)}
      className={clsx(tone === 'auto' && 'hidden dark:block', className)}
    />
  )
  if (tone === 'onDark') return dark
  return (
    <>
      <img
        src="/wordmark-on-light.png"
        alt="Pitwall Guru"
        height={height}
        width={Math.round(height * RATIO_LIGHT)}
        className={clsx('dark:hidden', className)}
      />
      {dark}
    </>
  )
  /* eslint-enable formatjs/no-literal-string-in-jsx */
}

/** The three-stripe motif, pinned to the top right of a `relative overflow-hidden` parent. */
export function Stripes({ className }: { className?: string }) {
  return (
    <img
      src="/stripes.svg"
      alt=""
      aria-hidden="true"
      className={clsx('pointer-events-none absolute right-0 top-0 select-none', className)}
    />
  )
}
