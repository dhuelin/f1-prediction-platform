import { useCallback, type ReactNode } from 'react'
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

type RichValues = Record<string, string | number | Date | null | undefined | ((chunks: ReactNode[]) => ReactNode)>

/** Like useT, for messages with tags: `t('x', { name, b: (c) => <strong>{c}</strong> })` for `<b>{name}</b>`. */
export function useTRich() {
  const intl = useIntl()
  return useCallback(
    (id: MessageId, values: RichValues): ReactNode =>
      (intl.formatMessage as (descriptor: { id: string }, values: RichValues) => ReactNode)({ id }, values),
    [intl],
  )
}
