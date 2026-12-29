import { useEffect } from 'react'
import { useRouteError } from 'react-router-dom'
import { Card } from '@/components/ui/Card'
import { ErrorState } from '@/components/ui/StateMessage'
import { reportCrash } from '@/debug/crash'
import { useT } from '@/i18n'

/** What the browsers say when a page's code can't be fetched: offline, or an old tab after a deploy. */
const NOT_FETCHED = /dynamically imported module|importing a module script failed/i

/** Shown when a page can't be loaded (offline, for example) or fails while it is drawn. */
export function PageError() {
  const t = useT()
  const error = useRouteError()
  // The router caught the error, so nothing else reports it (#359).
  useEffect(() => {
    if (!(error instanceof Error && NOT_FETCHED.test(error.message))) reportCrash(error)
  }, [error])
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Card>
        <ErrorState message={t('common.pageError')} onRetry={() => window.location.reload()} />
      </Card>
    </main>
  )
}
