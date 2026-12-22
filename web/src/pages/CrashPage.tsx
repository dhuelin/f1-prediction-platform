import { useEffect } from 'react'
import { useRouteError } from 'react-router-dom'
import { Button } from '@/components/ui/Button'
import { reportCrash } from '@/debug/crash'
import { useT } from '@/i18n'
import { usePageTitle } from '@/lib/usePageTitle'

/**
 * Shown when a page crashes while rendering (#359). The router catches those
 * errors, so this is also where they are reported. Both buttons load the app
 * afresh: whatever broke may still be in memory.
 */
export function CrashPage() {
  const t = useT()
  const error = useRouteError()
  usePageTitle(t('crash.title'))
  useEffect(() => { reportCrash(error) }, [error])

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-bg px-6 text-center">
      <h1 className="text-2xl font-bold text-text-primary">{t('crash.title')}</h1>
      <p role="alert" className="max-w-sm text-text-secondary">{t('crash.body')}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={() => window.location.reload()}>{t('crash.reload')}</Button>
        <Button variant="outline" onClick={() => window.location.assign('/')}>{t('crash.home')}</Button>
      </div>
    </main>
  )
}
