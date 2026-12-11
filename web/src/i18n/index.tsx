/**
 * Translations (dhuelin/app-ci POLICIES.md §7). Every user-facing text is a
 * key in locales/<lang>.json, an ICU message: `{name}` placeholders and
 * `{count, plural, one {# point} other {# points}}` plurals, formatted by
 * react-intl (FormatJS). English only for now; adding a language is one PR:
 * a catalogue, picking it here, and l10n.json (docs/LOCALISATION.md).
 */
import type { ReactNode } from 'react'
import { IntlProvider } from 'react-intl'
import en from './locales/en.json'
import { LOCALE } from './locale'

export function I18nProvider({ children }: { children: ReactNode }) {
  return (
    <IntlProvider locale={LOCALE} defaultLocale={LOCALE} messages={en}>
      {children}
    </IntlProvider>
  )
}

// eslint-disable-next-line react-refresh/only-export-components -- re-exports, not components
export { useT, useTRich, type MessageId } from './useT'
export { LANGUAGE, LOCALE } from './locale'
