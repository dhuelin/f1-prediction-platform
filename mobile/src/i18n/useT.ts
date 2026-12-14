import { useCallback } from 'react'
import { useIntl } from 'react-intl'
import type en from './locales/en.json'

/** A key of the catalogue: a typo fails `tsc`. Placeholder names are not checked. */
export type MessageId = keyof typeof en
type Values = Record<string, string | number | Date | null | undefined>

/** `t('login.submit')`, `t('points.count', { count })`; stable across renders. */
export function useT() {
  const intl = useIntl()
  return useCallback((id: MessageId, values?: Values) => intl.formatMessage({ id }, values), [intl])
}
