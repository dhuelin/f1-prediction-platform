# Localisation

Pitwall Guru follows the shared translation policy in
[dhuelin/app-ci POLICIES.md §7](https://github.com/dhuelin/app-ci/blob/main/POLICIES.md#7-translations).
It ships **English only** (owner's decision, 2026-12-11) but is being made
translation-ready, so a language is one pull request later.

## Where the copy lives

| App | Catalogue | Code |
|---|---|---|
| Web (`web/`) | `web/src/i18n/locales/en.json` | `useT()` from `web/src/i18n` |
| Mobile (`mobile/`) | `mobile/src/i18n/locales/en.json` | `useT()` from `mobile/src/i18n` |

Messages are ICU, formatted by react-intl (FormatJS): `{name}` placeholders,
`{count, plural, one {# point} other {# points}}` for counts (never
`n === 1 ? ... : ...`). Keys are typed (`MessageId`), so a missing key fails
`tsc`. Keys are grouped by screen (`login.submit`); shared words go under
`common.`. Terms come from the terminology table in [DESIGN.md](DESIGN.md).

Dates use `LOCALE` from the i18n module (`en-GB` day-month order, #182).

## Moving a screen

Screens move over one at a time: whenever a pull request touches a screen
that still has literal text, it moves that screen's text into the catalogue.
On the web, ESLint's `formatjs/no-literal-string-in-jsx` warns about every
literal left (`npm run lint` in `web/`); it becomes an error once none are
left. Mobile has no ESLint yet: the reviewer checks it. Progress: #278.

Not copy: the brand name "Pitwall Guru", driver and team names from the API.

## Adding a language

One pull request: `locales/<lang>.json` in both apps (every key, every CLDR
plural category), the language in `l10n.json` (`languages` and each
catalogue's `translations`), language detection in both i18n modules,
`ios.infoPlist.CFBundleLocalizations` in `mobile/app.json` (plus an
`expo` declaration in `l10n.json`), Android `locales_config` via the
Expo config, a column in DESIGN.md's terminology table, push and email texts
in the backend, and the store listings.
