/**
 * Translations (dhuelin/app-ci POLICIES.md §7). Every user-facing text is a
 * key in locales/<lang>.json, an ICU message: `{name}` placeholders and
 * `{count, plural, one {# point} other {# points}}` plurals, formatted by
 * react-intl (FormatJS, Hermes has Intl.PluralRules). English only for now; adding a
 * language is one PR: a catalogue, an entry in CATALOGUES and l10n.json.
 *
 * Dates keep the en-GB day-month order (#182, as on the web) while English is the only
 * language; with more languages the locale follows the chosen language.
 */
import type { ReactNode } from 'react'
import { Text } from 'react-native'
import { IntlProvider, useIntl } from 'react-intl'
import en from './locales/en.json'

export type MessageId = keyof typeof en
type Values = Record<string, string | number | Date | null | undefined>

/** The language the app shows, and the locale its numbers and dates use. */
export const LANGUAGE = 'en'
export const LOCALE = 'en-GB'

export function I18nProvider({ children }: { children: ReactNode }) {
  return (
    <IntlProvider locale={LOCALE} defaultLocale={LOCALE} messages={en} textComponent={Text}>
      {children}
    </IntlProvider>
  )
}

/** `t('login.title')`, `t('points.count', { count })`: typed keys, so a typo fails the build. */
export function useT() {
  const intl = useIntl()
  return (id: MessageId, values?: Values) => intl.formatMessage({ id }, values)
}
