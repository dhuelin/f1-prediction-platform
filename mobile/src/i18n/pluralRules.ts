/**
 * ICU `plural` and `selectordinal` messages need Intl.PluralRules. Where the
 * JS engine has none, react-intl shows the raw message, so this fills the gap
 * with the English rules. It does nothing when the engine has its own.
 *
 * English only: before adding a language, replace this with
 * `@formatjs/intl-pluralrules` and that language's locale data
 * (docs/LOCALISATION.md).
 */
type Category = 'one' | 'two' | 'few' | 'other'

class EnglishPluralRules {
  private readonly ordinal: boolean

  constructor(_locales?: string | string[], options?: { type?: 'cardinal' | 'ordinal' }) {
    this.ordinal = options?.type === 'ordinal'
  }

  static supportedLocalesOf(locales: string | string[]): string[] {
    return (Array.isArray(locales) ? locales : [locales]).filter((l) => l.toLowerCase().startsWith('en'))
  }

  select(n: number): Category {
    if (!this.ordinal) return n === 1 ? 'one' : 'other'
    const mod10 = n % 10
    const mod100 = n % 100
    if (mod10 === 1 && mod100 !== 11) return 'one'
    if (mod10 === 2 && mod100 !== 12) return 'two'
    if (mod10 === 3 && mod100 !== 13) return 'few'
    return 'other'
  }

  resolvedOptions() {
    return { locale: 'en', type: this.ordinal ? 'ordinal' : 'cardinal', pluralCategories: ['one', 'two', 'few', 'other'] }
  }
}

const intl = globalThis.Intl as unknown as { PluralRules?: unknown } | undefined
if (intl && typeof intl.PluralRules !== 'function') {
  intl.PluralRules = EnglishPluralRules
}
