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
| **Locked** / **Locks at** | A prediction (or season picks) can no longer change: from qualifying, or sprint qualifying for a sprint | Closed, deadline passed, frozen |
| **Grand Prix** / **Sprint** | The two sessions a player predicts on a sprint weekend | Main race, feature race |
| **Round** | A race weekend's number in the season ("Round 3") | Race number |
| **Bonus bet** | A stake of points on fastest lap, DNF/DSQ/DNS or safety cars | Side bet, wager |
| **Stake** | The points put on a bonus bet | Bet amount |
| **Void** | A bonus bet that is neither won nor lost (no safety-car data) | Cancelled bet, refunded |
| **League** | A group of players with its own scoring rules | Group, competition |
| **Public league** / **Private league** | Anyone can find and join it / joined by invite only | Open, closed |
| **Invite code** / **Invite link** | How someone joins a private league | Join code, key |
| **Admin** | The member who manages a league's rules and members | Owner, host |
| **Member** | A player in a league | Participant |
| **Standings** | The league table, by points | Leaderboard, ranking |
| **Points** / **pts** | What a player scores; "pts" next to a number | Score (as a unit) |
| **Catch-up points** | Points a late joiner starts with | Bonus points, handicap |
| **Half points** | A race stopped early | Partial points |
| **Cancelled** | A race that scores nothing | Abandoned, void |
| **Season picks** | Top 3 of both championships, made before the opener | Pre-season predictions, futures |
| **Projected** | Live points while a race runs, not final | Estimated, provisional |
| **Live** | A session that is running now | In progress, ongoing |

## Dates and times

One format everywhere, in the reader's own time zone (`web/src/lib/dates.ts`):

- Date: `13 Dec 2026`
- Date and time: `Sat 13 Dec, 15:00`
- Time: `15:00` (24-hour)

## Colour and contrast

- Text meets WCAG AA (4.5:1) in light and dark mode. Use the tokens, never raw
  Tailwind shades, for text: `text-text-primary`, `text-text-secondary`,
  `text-text-muted`, `text-success`, `text-danger`, `text-warning`, `text-info`,
  `text-brand` (brand red as text) and `text-bronze` (3rd place), defined in
  `web/src/styles/tokens.css`.
- The token colours are plain CSS variables, so Tailwind opacity modifiers
  (`bg-danger/10`) don't work on them. Use raw shades (`bg-red-500/10`,
  `border-red-500/30`) for tinted fills and borders, which don't carry meaning
  alone.
- Mobile: text takes `useTheme().colors` (`c.error`, `c.success`, …), which
  switch to the 700 shades in light mode. `colors` from `theme/tokens.ts` are
  for fills and borders.

## Components and states

- Every list designs four states: loading (skeleton with a "Loading…" label),
  error (message and Retry), empty (what to do next) and populated.
- Navigation is a link, styled as a button where needed (`LinkButton`), never a
  button inside a link.
- One page has one `<main>` (the app layout's). Pages start with a `<div>`.
- Tabs use `role="tablist"`/`role="tab"` with `aria-selected` and keep the
  active tab in the URL (`?tab=members`).
- Notices use the shared `Toast` with `useToast` (bottom-centre on phones). It
  stays mounted so screen readers announce each message.
- No flag emoji: they don't render on Windows.
