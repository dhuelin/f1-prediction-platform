import { useRef, useState } from 'react'
import { useT } from '@/i18n'
import { reportName, type NameKind } from '@/api/names'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { errorMessage } from '@/lib/errors'

export interface ReportableName {
  kind: NameKind
  id: string
  name: string
}

/** Pick an offensive player or league name and send it to support (#387). */
export function ReportNameModal({ names, open, onClose }: { names: ReportableName[]; open: boolean; onClose: () => void }) {
  const t = useT()
  const [chosen, setChosen] = useState('')
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // An answer that arrives after closing belongs to nobody.
  const opening = useRef(0)

  function close() {
    opening.current += 1
    onClose()
    setChosen('')
    setSent(false)
    setError(null)
  }

  async function send() {
    const target = names.find((n) => n.id === chosen)
    if (!target) return
    const mine = opening.current
    setSending(true)
    setError(null)
    try {
      await reportName(target.kind, target.id)
      if (mine === opening.current) setSent(true)
    } catch (err: unknown) {
      if (mine === opening.current) setError(errorMessage(err, { 429: t('reportName.tooMany') }))
    } finally {
      setSending(false)
    }
  }

  return (
    <Modal open={open} onClose={close} title={t('reportName.title')} size="sm">
      <div className="space-y-4">
        {sent ? (
          <p role="status" className="text-sm text-text-secondary">{t('reportName.sent')}</p>
        ) : (
          <>
            <p className="text-sm text-text-secondary">{t('reportName.body')}</p>
            <label className="block text-sm font-medium text-text-secondary">
              {t('reportName.which')}
              <select
                value={chosen}
                onChange={(e) => setChosen(e.target.value)}
                className="mt-1 min-h-11 w-full rounded-lg border border-border-strong bg-surface px-3 text-base text-text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-fill"
              >
                <option value="">{t('reportName.choose')}</option>
                {names.map((n) => (
                  <option key={n.id} value={n.id}>
                    {n.kind === 'LEAGUE' ? t('reportName.leagueOption', { name: n.name }) : n.name}
                  </option>
                ))}
              </select>
            </label>
            {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          </>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={close}>{t(sent ? 'common.close' : 'common.cancel')}</Button>
          {!sent && (
            <Button size="sm" loading={sending} disabled={!chosen} onClick={() => void send()}>{t('reportName.confirm')}</Button>
          )}
        </div>
      </div>
    </Modal>
  )
}
