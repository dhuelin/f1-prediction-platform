import { Card } from '@/components/ui/Card'
import { ErrorState } from '@/components/ui/StateMessage'
import { useT } from '@/i18n'

/** Shown when a page can't be loaded (offline, for example) or fails while it is drawn. */
export function PageError() {
  const t = useT()
  return (
    <main className="mx-auto max-w-3xl px-4 py-8">
      <Card>
        <ErrorState message={t('common.pageError')} onRetry={() => window.location.reload()} />
      </Card>
    </main>
  )
}
