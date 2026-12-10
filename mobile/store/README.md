# Store listings: Pitwall Guru

Listing texts live in [`listing.json`](listing.json), one entry per locale and
store. Run `python3 mobile/tools/check-listing.py` after changing them: it checks
the character limits and that no Formula 1 trademark is used (only the
disclaimer may name "the Formula 1 companies").

Console progress (what is created where, and what is still open) is in
[docs/DEPLOYMENT.md](../../docs/DEPLOYMENT.md#app-identity-and-store-accounts).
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
| Copyright | 2027 Denis Huelin |
| Export compliance | `ITSAppUsesNonExemptEncryption = false` (only system HTTPS) |
| iPad | Not supported (`supportsTablet: false`), so no iPad screenshots |

**Age rating:** Simulated gambling: *Infrequent/Mild* (bonus bets stake points,
never money). Contests: No. Real-money gambling: No. Unrestricted web access: No.
User-generated content: display names and league names are visible to league
members. Everything else: None.

**App Privacy** (no tracking, nothing used for ads):

| Data type | Linked to user | Purpose |
| --- | --- | --- |
| Contact info → Email address | Yes | App functionality (account, password reset) |
| Contact info → Name (display name) | Yes | App functionality (shown in leagues) |
| Identifiers → User ID | Yes | App functionality |
| Identifiers → Device ID (push token) | Yes | App functionality (notifications) |
| Usage data → Product interaction | Yes | Analytics (own server only), app functionality |
| User content → Other (predictions, bets) | Yes | App functionality |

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
| Content rating (IARC) | Category "Game". Simulated gambling: Yes. Users interact (display names in leagues): Yes. Shares location: No. Digital purchases: No. Expect PEGI 12 / Teen |
| Target audience | 18 and over (simulated gambling; avoids the Families policy) |
| News app / government / financial / health | No |
| Data safety | Export the console's CSV first and fill only the response column. Collected, not shared, encrypted in transit, deletion in the app: email, name, user IDs, device IDs (push token), app interactions, other user content (predictions). Purposes: app functionality, analytics. No location, contacts, payment info or advertising ID |

## Graphics (to make before submission)

- Icon 1024×1024 (iOS) and 512×512 (Play); feature graphic 1024×500, no alpha.
- iPhone 6.9" screenshots 1320×2868 (3 to 10) and Play phone screenshots (2 to 8).
- Screens, in this order: Predict (top 10 picked), league standings, live
  projected score, race results with points per pick, Home with next race.
  Use fictional players, no team or series logos and no official car photos.
