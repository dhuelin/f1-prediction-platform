/**
 * Translations (dhuelin/app-ci POLICIES.md §7). Every user-facing text is a
 * key in locales/<lang>.json, an ICU message: `{name}` placeholders and
 * `{count, plural, one {# point} other {# points}}` plurals, formatted by
 * react-intl (FormatJS; ./pluralRules covers engines without Intl.PluralRules). English only for now; adding a language is one PR:
 * a catalogue, picking it here, and l10n.json (docs/LOCALISATION.md).
 */
import './pluralRules'
import type { ReactNode } from 'react'
import { Text } from 'react-native'
import { IntlProvider } from 'react-intl'
import en from './locales/en.json'
import { LOCALE } from './locale'

export function I18nProvider({ children }: { children: ReactNode }) {
  return (
    <IntlProvider locale={LOCALE} defaultLocale={LOCALE} messages={en} textComponent={Text}>
      {children}
    </IntlProvider>
  )
}

export { useT, type MessageId } from './useT'
export { LANGUAGE, LOCALE } from './locale'
