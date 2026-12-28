import { useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useT } from '@/i18n'
import { useDebugStore } from './debugStore'

const TAPS = 7

/**
 * The version, under the disclaimer. Seven clicks turn on debug mode and open
 * it; while it is on, a link next to the version opens it.
 */
export function VersionLine() {
  const t = useT()
  const navigate = useNavigate()
  const { enabled, setEnabled } = useDebugStore()
  const taps = useRef(0)

  function onTap() {
    if (enabled) return
    taps.current += 1
    if (taps.current < TAPS) return
    taps.current = 0
    setEnabled(true)
    navigate('/debug')
  }

  return (
    <p className="mt-2 flex items-center justify-center gap-3 text-xs text-text-muted">
      {/* Hidden on purpose, so not a button; /debug is the way in for keyboards. */}
      <span className="select-none py-1" onClick={onTap}>
        {__APP_COMMIT__
          ? t('debug.versionCommit', { version: __APP_VERSION__, commit: __APP_COMMIT__ })
          : t('debug.versionOnly', { version: __APP_VERSION__ })}
      </span>
      {enabled && (
        <Link
          to="/debug"
          className="inline-flex min-h-11 items-center font-semibold text-text-secondary underline underline-offset-2 hover:text-text-primary"
        >
          {t('debug.title')}
        </Link>
      )}
    </p>
  )
}
