/**
 * One date format everywhere (#182): "13 Dec 2026", "Sat 13 Dec, 15:00",
 * "15:00", in the reader's own time zone. Day-month order reads the same in
 * every locale the app is used in, where "12/5/2026" does not.
 */
const LOCALE = 'en-GB'

const dateFormat = new Intl.DateTimeFormat(LOCALE, { day: 'numeric', month: 'short', year: 'numeric' })
const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, {
  weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
})
const timeFormat = new Intl.DateTimeFormat(LOCALE, { hour: '2-digit', minute: '2-digit' })

type DateLike = string | number | Date

const toDate = (d: DateLike) => (d instanceof Date ? d : new Date(d))

/** "13 Dec 2026" */
export function formatDate(d: DateLike): string {
  return dateFormat.format(toDate(d))
}

/** "Sat 13 Dec, 15:00" */
export function formatDateTime(d: DateLike): string {
  return dateTimeFormat.format(toDate(d))
}

/** "15:00" */
export function formatTime(d: DateLike): string {
  return timeFormat.format(toDate(d))
}
