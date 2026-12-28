import { useState } from 'react'
import { createPortal } from 'react-dom'
import apiClient from '@/api/client'
import { Button } from '@/components/ui/Button'
import { Modal } from '@/components/ui/Modal'
import { useT } from '@/i18n'

/** The season's lock times as a calendar; public, see CalendarFeedController in pitwall-api (#394). */
function feedUrl(): string {
  return new URL('/f1/calendar.ics', apiClient.defaults.baseURL || window.location.origin).href
}

/** Subscribing keeps the times right when the calendar changes; the file is a copy of today's times. */
export function AddToCalendar() {
  const t = useT()
  const [open, setOpen] = useState(false)
  const [copied, setCopied] = useState<'yes' | 'failed' | null>(null)
  const feed = feedUrl()
  const subscribe = feed.replace(/^https?:/, 'webcal:')
  const choices = [
    { href: subscribe, title: t('calendar.apple'), hint: t('calendar.appleHint') },
    { href: `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(subscribe)}`, title: t('calendar.google'), hint: t('calendar.googleHint'), newTab: true },
    { href: feed, title: t('calendar.file'), hint: t('calendar.fileHint') },
  ]
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(feed)
      setCopied('yes')
    } catch {
      setCopied('failed')
    }
  }
  const row = '-mx-3 block rounded-md px-3 py-3 text-left hover:bg-surface-raised'
  return (
    <>
      <Button variant="secondary" className="mt-3" onClick={() => { setCopied(null); setOpen(true) }}>{t('calendar.add')}</Button>
      {/* Outside the race hero, which stays dark in light mode. */}
      {createPortal(<Modal open={open} onClose={() => setOpen(false)} title={t('calendar.add')} description={t('calendar.about')} size="sm">
        <ul className="divide-y divide-border">
          {choices.map((c) => (
            <li key={c.href}>
              <a
                href={c.href}
                onClick={() => setOpen(false)}
                {...(c.newTab ? { target: '_blank', rel: 'noreferrer' } : {})}
                className={row}
              >
                <span className="block text-[15px] font-semibold text-text-primary">{c.title}</span>
                <span className="block text-[13px] text-text-secondary">{c.hint}</span>
              </a>
            </li>
          ))}
          <li>
            <button type="button" onClick={() => void copy()} className={`${row} w-[calc(100%+1.5rem)]`}>
              <span className="block text-[15px] font-semibold text-text-primary">{t('calendar.copy')}</span>
              <span className="block break-words text-[13px] text-text-secondary" aria-live="polite">
                {copied === 'yes' ? t('calendar.copied') : copied === 'failed' ? feed : t('calendar.copyHint')}
              </span>
            </button>
          </li>
        </ul>
      </Modal>, document.body)}
    </>
  )
}
