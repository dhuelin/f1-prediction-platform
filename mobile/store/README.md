# Store listings: Pitwall Guru

Listing texts live in [`listing.json`](listing.json), one entry per locale and
store. Run `python3 mobile/tools/check-listing.py` after changing them: it checks
the character limits and that no Formula 1 trademark is used (only the
disclaimer may name "the Formula 1 companies").

Console progress (what is created where, and what is still open) is in
[docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md#app-identity-and-store-accounts).

## Before submission: every claim must work in the phone app

Apple (2.3, 2.3.3) and Google reject listings that describe missing features.
Checked against the code on 2026-12-29 (#390); check again before each submission:

| Listing claim | Where it is in the phone app |
| --- | --- |
| Top 10 for every race and sprint | Predict |
| Season picks | Home, until the opener's first qualifying (sprint qualifying on a sprint weekend) |
| Bonus bets | Predict |
| Private leagues, invite links, own scoring rules, public leagues | Leagues |
| Weekend schedule in local time with lock times | Home |
| Reminder before each lock, only without a pick (the season opener gets an extra one about three days ahead) | Push; needs permission. iPhone: confirm one real push from production first (#453) |
| Standings and race report | Leagues and Home, after the results are in |
| `pitwall.guru/privacy/` and `/support/` | Linked from sign-in and Profile |

**Live is not in the listing** and not in the screenshots: without paid live data
the screen has nothing to show during a race (#377). Add the claim back only if
the owner pays for the data and it has worked in a real session. The screen is hidden
for the launch (`LIVE_SCREEN` in `mobile/src/lib/features.ts`): during a race Home says
that the prediction is saved and links to Everyone's picks.

**Privacy policy:** it must say that other players see your picks and bets after the
lock (#215) before the first submission.

**Submit only builds made from a `vX.Y.Z` tag** (the closed test: a manual Android
run with track `closed`). Other nightly and manual builds
still let testers switch to the test server (Profile, Debug); tag builds do not.

Every answer below must match what the app and `pitwall-api` actually do; change
it here when the app changes.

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

**Age rating:** Simulated gambling: *Frequent* (bonus bets stake points, never
money, but on every race weekend). That gives 18+, the same audience as on Google
Play; *Infrequent* would give 13+ (Australia 18+ either way). Contests: *Frequent*
(leagues with rankings; no prizes). To enter in App
Store Connect. Real-money gambling: No. Unrestricted web access: No.
User-generated content: Yes. Display names and league names; every player is in the
global league, so all players can see names. For guideline 1.2 and Play's user content policy (#387): the server
refuses offensive names, a league has "Report a name", and the owner resets
reported names at `https://app.pitwall.guru/admin/names`. Everything else: None.

**Countries:** leave South Korea out, as on Google Play. With *Frequent* simulated
gambling in the Games category Apple asks for a rating number of the Korean game
authority (GRAC). China mainland and Vietnam can require game licences: check what
App Store Connect asks for, or leave them out too.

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

**Review notes** (paste as is):

> Pitwall Guru is a free prediction game about motor races. Players rank the top 10
> before qualifying, score points and compare them in leagues.
>
> Sign in: with any Apple Account through Sign in with Apple, or with the review
> account in the sign-in fields. Delete the account: Profile > Delete account.
>
> Bonus bets use game points only. Players get points from their predictions and bets,
> and late joiners start with the league's average. Points cannot be bought, sold, or
> exchanged for money or prizes. There are no purchases and no ads.
>
> Display names and league names are the only content players write. The server
> refuses offensive names, and every league has "Report a name"; we check the reports
> and reset the name.
>
> Home shows the next race weekend with its schedule. Predictions are open until
> qualifying starts.

Review account `reviewer@pitwall.guru` (password only in App Store Connect).

## Google Play Console

| Card | Answer |
| --- | --- |
| App name / default language / app or game / free | Pitwall Guru / English (US) / Game (Sports) / Free |
| Store listing | `listing.json` → `play` |
| Category / tags | Game → Sports. Tags: Racing, Sports |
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
- Screenshots are in `screenshots/`, numbered in upload order: Predict, league
  standings, everyone's picks, race report, History, Home.
  - `iphone-6.3/` 1206×2622: the size App Store Connect requires (3 to 10).
  - `iphone-6.9/` 1320×2868: optional, for large displays. The 6.3" set is
    scaled down from it.
  - `google-play/` 1080×1920: Play only takes 9:16 or 16:9 (2 to 8).
- They come from a browser build of the phone app with simulated players.
  Use fictional players, no team or series logos and no official car photos.
