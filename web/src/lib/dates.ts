/**
 * One date format everywhere (#182): "13 Dec 2026", "Sat 13 Dec, 15:00",
 * "15:00", in the reader's own time zone. Day-month order reads the same in
 * every locale the app is used in, where "12/5/2026" does not.
 */
import { LOCALE } from '@/i18n/locale'

const dateFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' })
const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
})
const dayFormat = new Intl.DateTimeFormat(LOCALE, { weekday: 'short' })
const timeFormat = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' })

type DateLike = string | number | Date

/** A date the API sent wrong shows as a dash instead of crashing the page. */
function format(f: Intl.DateTimeFormat, d: DateLike): string {
  const date = d instanceof Date ? d : new Date(d)
  return Number.isNaN(date.getTime()) ? '—' : f.format(date)
}

/** "13 Dec 2026" */
export const formatDate = (d: DateLike) => format(dateFormat, d)

/** "Sat 13 Dec, 15:00" */
export const formatDateTime = (d: DateLike) => format(dateTimeFormat, d)

/** "15:00" */
export const formatTime = (d: DateLike) => format(timeFormat, d)

/** "Sat" */
export const formatDay = (d: DateLike) => format(dayFormat, d)
