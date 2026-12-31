# Design

Rules for the web app (`web/`) and the mobile app (`mobile/`) so they look and
read the same. Add a row to the terminology table before you introduce a new
term in the UI (app-policies: one word per state). The table is also the
translation glossary ([LOCALISATION.md](LOCALISATION.md)).

## Terminology

| Use | For | Not |
| --- | --- | --- |
| **Prediction** | A player's ranked top N for one race or sprint | Tip, guess, entry |
| **Picks** | The drivers inside a prediction; "Everyone's picks" is the league view after the lock | Selections |
| **Locked** / **Locks at** | A prediction (or season picks) can no longer change: from qualifying, or sprint qualifying for a sprint; season picks from the opener's first qualifying | Closed, deadline passed, frozen |
| **Grand Prix** / **Sprint** | The two sessions a player predicts on a sprint weekend | Main race, feature race |
| **Reserve driver** | A driver on the season's list who hasn't raced in it | Test driver, third driver |
| **Round** | A race weekend's number in the season ("Round 3") | Race number |
| **Bonus bet** | A stake of points on fastest lap, DNF/DSQ/DNS or safety cars | Side bet, wager |
| **Stake** | The points put on a bonus bet | Bet amount |
| **Void** | A bonus bet that is neither won nor lost (no safety-car data) | Cancelled bet, refunded |
| **League** | A group of players with its own scoring rules | Group, competition |
| **Public league** / **Private league** | Anyone can find and join it / joined by invite only | Open, closed |
| **Everyone plays** | The badge on the global league every player is in (Classic rules, no admin) | World league, all players |
| **Invite code** / **Invite link** | How someone joins a private league | Join code, key |
| **Rule set** | A ready-made set of league rules picked when creating a league: Classic, Casual, Expert, High stakes | Preset, template, mode |
| **Admin** | The member who manages a league's rules and members | Owner, host |
| **Member** | A player in a league | Participant |
| **Standings** | The league table, by points | Leaderboard, ranking |
| **Last round** | The latest scored round: a player's points in it ("+12 last round") and the places it moved them (arrow and number) | Previous race, form, delta |
| **Race report** | The Home card about the last round: your points, league average and best, best pick | Recap, summary |
| **First steps** | The Home card for new players: predict, season picks, league, invite; gone when all are done | Onboarding, checklist, getting started |
| **Weekend schedule** | The session times under the countdown on Home: sprint qualifying, sprint, qualifying, Grand Prix | Timetable, sessions |
| **Points** / **pts** | What a player scores; "pts" next to a number | Score (as a unit) |
| **Catch-up points** | Points a late joiner starts with | Bonus points, handicap |
| **Half points** | A race stopped early | Partial points |
| **Cancelled** | A race that scores nothing | Abandoned, void |
| **Season picks** | Top 3 of both championships, made before the opener | Pre-season predictions, futures |
| **Projected** | Live points while a race runs, not final | Estimated, provisional |
| **Debug mode** | The hidden page with app, server and activity details, for finding problems (seven taps on the version line) | Developer mode, diagnostics |
| **Live** | A session that is running now | In progress, ongoing |

## Dates and times

One format everywhere, in the reader's own time zone (`web/src/lib/dates.ts`):

- Date: `13 Dec 2026`
- Date and time: `Sat 13 Dec, 15:00`
- Time: `15:00` (24-hour)

## Visual direction

"Night race pit wall" (#282, mockups linked there): cool near-black surfaces,
large condensed numerals, one red, team colours as thin bars. The mascot shows
at entry points and empty states, not on working screens.

Because the app is unofficial:

- Display type (big, condensed, italic) shows the **country** ("AUSTRIA"). The
  race name ("Austrian Grand Prix") stays in plain body text.
- No F1 logos or typefaces, no team names or logos, no driver photos. Team
  colours appear only as a 4 px bar or a dot, and never in the brand red.
- The disclaimer with the trademark sentence stays in the footer and on the
  sign-in screen.
- Fonts and icons are open licences; their texts are in
  [THIRD_PARTY_LICENSES.md](../THIRD_PARTY_LICENSES.md).

## Colour and contrast

Tokens live in `web/src/styles/tokens.css` and `mobile/src/theme/tokens.ts` with
the same values. On the web they are RGB channels, so opacity modifiers work
(`bg-brand-fill/10`).

| Token (web class) | Dark | Light | Use |
| --- | --- | --- | --- |
| `bg` | #0D0F11 | #F2F3F5 | Page |
| `surface` | #15181C | #FFFFFF | Cards, bars |
| `surface-raised` | #1D2126 | #F7F8FA | Rows on cards, inputs, hover |
| `surface-3` | #262B32 | #ECEEF1 | Pressed, chips, secondary buttons |
| `border` / `border-strong` | #2A2F36 / #6B7480 | #E1E4E8 / #7C8590 | Hairlines / inputs and outline buttons |
| `text-primary` / `-secondary` / `-muted` | #F4F5F7 / #AEB5BF / #8C95A1 | #0D0F11 / #4A525C / #626B77 | Text |
| `brand-fill` | #E8002D | #E8002D | Primary button, Live, the "you" edge |
| `text-brand`, `brand-tint` | #FF5C72, #2A1218 | #C00024, #FDECEF | Red as text, tinted rows |
| `success`, `warning`, `info` (+ `-tint`), `danger` | #3DDC84, #FFB224, #6BB1FF, #FF6B6B | #137A3F, #8F5200, #1B5FD1, #B91C1C | Status text on a tint |
| `purple` | #B99AFF | #6B3FD4 | Fastest lap only |
| `gold` / `silver` / `bronze` | #F5C542 / #C9D0D9 / #E0915A | #7A5A00 / #5B6470 / #9A4E1C | Ranks 1 to 3 |

- Text meets WCAG AA (4.5:1) in light and dark mode. Use the tokens, never raw
  Tailwind shades, for text and for new tints.
- **Red is rationed**: one `brand-fill` button per screen (the main action)
  plus the Live badge. Points are neutral numerals; gains are `success`.
  Destructive buttons are outlines (`danger`); only the confirming button in a
  confirmation dialog is filled (`danger-solid`).
- Elevation is by surface level. Cards have no shadow, and a border only in
  light mode; shadows (`shadow-overlay`) are for menus, sheets, toasts and
  sticky bars.
- `.ink` (web) keeps a hero surface dark in light mode.
- Mobile: text takes `useTheme().colors` (`c.error`, `c.success`, …), which
  switch per theme. `colors` from `theme/tokens.ts` are for fills and borders.

## Type

- **Display: Barlow Condensed** 600/700 (and 700 italic for the hero): page
  titles (`h1`), positions, points, countdown, driver codes, upper-case section
  labels. Web: `font-display`. Mobile: `typography.display`, `displayBold`,
  `displayItalic`.
- **Text: Inter** on the web (400/500/600); the system font on mobile.
- Numbers use tabular figures. Minimum text size 13 px (12 for section labels and badges, 11 for tab labels).
- Radius: 8 chips, 12 buttons, inputs and rows, 16 cards, 24 hero.
- Icons: one outline set (Lucide paths, 24 px grid, 1.75 px stroke). No emoji,
  no text glyphs as icons.

## Components and states

- Every list designs four states: loading (skeleton with a "Loading…" label),
  error (message and Retry), empty (what to do next) and populated.
- Navigation is a link, styled as a button where needed (`LinkButton`), never a
  button inside a link.
- One page has one `<main>` (the app layout's). Pages start with a `<div>`.
- Tabs use `role="tablist"`/`role="tab"` with `aria-selected` and keep the
  active tab in the URL (`?tab=members`).
- One choice out of a few uses `Segmented`; the chosen part is neutral
  (`surface-3`), as is a switch that is on (phone app: `text-secondary`). Red stays with the main action.
- Avatars (phone app) have one of six helmet colours, picked from the name, so a
  player looks the same everywhere. None is the brand red; "you" is a red ring.
- Drivers to pick (phone app) are tiles with the team bar, code and surname, race
  drivers first; reserves wait behind a button. While picking,
  the ranking sits below them, so a tap doesn't move the tiles.
- A ranking in little (`PickStrip`, phone app) is one row of ten cells: `success` with a
  check for exact, `warning` for one place off.
- Notices use the shared `Toast` with `useToast` (bottom-centre on phones). It
  stays mounted so screen readers announce each message.
- No flag emoji: they don't render on Windows.
