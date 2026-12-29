# Store listings: Pitwall Guru

Listing texts live in [`listing.json`](listing.json), one entry per locale and
store. Run `python3 mobile/tools/check-listing.py` after changing them: it checks
the character limits and that no Formula 1 trademark is used (only the
disclaimer may name "the Formula 1 companies").

Console progress (what is created where, and what is still open) is in
[docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md#app-identity-and-store-accounts).
## Before submission: every claim must work in the phone app

The listing describes 1.0 as planned for the 2027 launch. Today some of it
works only on the web or not yet. Apple (2.3, 2.3.3) and Google reject
listings that describe missing features, so each line must be done, or its
claim removed from `listing.json`, before the first submission:

| Listing claim | Status in the mobile app | Issue |
| --- | --- | --- |
| Bonus bets (and the simulated-gambling rating) | Web only | #180 |
| Top 10 for every sprint | Race only | #221 |
| Private leagues with invite codes, own scoring rules | Leagues created public, rules read-only | #221, #179 |
| Live projected score | Screen exists, no way to reach it | #181 |
| Reminder before the lock, only if not picked | Backend in PR #214; pushes do not reach phones yet | #208, #220 |
| `pitwall.guru/privacy/` and `/support/` pages live | Yes, and linked from the app | #212 |

**Submit only builds made from a `vX.Y.Z` tag** (the closed test: a manual Android
run with track `closed`). Other nightly and manual builds
still let testers switch to the test server (Profile, Debug); tag builds do not.

If bets ship, re-check the age rating level (bets come every race, so
"Frequent/Intense" may fit better than "Infrequent/Mild").

When league picks become visible to other members (#215), update the privacy
policy's "Who can see what". Every answer below must match what the app and `pitwall-api` actually do;
change it here when the app changes.

## App Store Connect

| Field | Value |
| --- | --- |
| Name, subtitle, promotional text, keywords, description | `listing.json` → `ios` |
| Bundle ID / SKU | `dev.huelin.pitwallguru` / `pitwall-guru-ios` |
| Primary category | Sports. Secondary: Games → Sports |
| Price | Free, no in-app purchases |
| Support URL / Marketing URL / Privacy URL | `https://pitwall.guru/support`, `https://pitwall.guru`, `https://pitwall.guru/privacy` |
| Copyright | Year of first publication + Denis Huelin |
| Export compliance | `ITSAppUsesNonExemptEncryption = false` (only system HTTPS) |
| iPad | Not supported (`supportsTablet: false`), so no iPad screenshots |

**Age rating:** Simulated gambling: *Infrequent/Mild* (bonus bets stake points,
never money). Contests: No. Real-money gambling: No. Unrestricted web access: No.
User-generated content: display names and league names are visible to league
members. For guideline 1.2 and Play's user content policy (#387): the server
refuses offensive names, a league has "Report a name", and the owner resets
reported names at `https://app.pitwall.guru/admin/names`. Everything else: None.

**App Privacy** (no tracking, nothing used for ads):

| Data type | Linked to user | Purpose |
| --- | --- | --- |
| Contact info → Email address | Yes | App functionality (account, password reset) |
| Contact info → Name (display name) | Yes | App functionality (shown in leagues) |
| Identifiers → User ID | Yes | App functionality |
| Identifiers → Device ID (push token) | Yes | App functionality (notifications) |
| User content → Other (predictions, bets) | Yes | App functionality |
| Usage data → Product interaction (days active, #351; where a sign-up came from, #393) | Yes | Analytics |
| Diagnostics → Crash data (Sentry, #359) | No | App functionality |

**Review notes:** "Sign in with Apple works with any Apple ID; or use the review
account below. Account deletion: Profile → Delete account. Outside the racing
season the next race card shows the next season's first race." Review account
`reviewer@pitwall.guru` (password set only in App Store Connect).

## Google Play Console

| Card | Answer |
| --- | --- |
| App name / default language / app or game / free | Pitwall Guru / English (US) / Game (Sports) / Free |
| Store listing | `listing.json` → `play` |
| Category / tags | Game → Sports. Tags: Racing, Sports, Fantasy sports |
| Contact | `support@pitwall.guru`, `https://pitwall.guru/support` |
| Privacy policy | `https://pitwall.guru/privacy` |
| App access | Restricted: review account `reviewer@pitwall.guru`, password only in the console |
| Ads | No (no ads SDK in the build) |
| Content rating (IARC) | Category "Game". Simulated gambling: Yes. Users interact (display names in leagues): Yes. Shares location: No. Digital purchases: No. Filed 2026-12-11 with gambling themes, racetrack-style betting and in-game currency ticked (bets mirror real race betting): PEGI 18, ESRB Teen, USK 16, Australia R18+. South Korea refused (GRAC review needed), so the app is unavailable there |
| Target audience | 18 and over (simulated gambling; avoids the Families policy) |
| News app / government / financial / health | No |
| Data safety | Export the console's CSV first and fill only the response column. Collected, not shared, encrypted in transit, deletion in the app and at `https://pitwall.guru/privacy#delete`: email, name, user IDs, device IDs (push token), other user content (predictions, bets), purpose app functionality; and App activity → App interactions (days active, #351, and where a sign-up came from, #393; both kept 90 days), purpose analytics, required (no opt-out in the app). No third-party analytics SDK. No location, contacts, payment info or advertising ID |
| Data safety: crash reports (#359) | Add App info and performance → Crash logs and Diagnostics, and tick Analytics (Google's purpose for diagnostics) for Device or other IDs too (Sentry's random installation id). Collected, not shared (Sentry is a service provider), required, not linked to the account |

## Closed test before production

The owner's Play account needs one (confirmed 2026-12-26, #373): see
[closed-test.md](closed-test.md) for the dates, the steps and the invitation.

## Graphics

- Done: Play icon 512×512 and feature graphic 1024×500 (no alpha) in
  `graphics/`, uploaded to the Play listing draft.
- Still to make: iOS icon 1024×1024 (no alpha, no rounded corners).
- iPhone 6.9" screenshots 1320×2868 (3 to 10) and Play phone screenshots (2 to 8).
- Screens, in this order: Predict (top 10 picked), league standings, live
  projected score, race results with points per pick, Home with next race.
  Use fictional players, no team or series logos and no official car photos.
