# Deployment and accounts

Manual setup steps done outside this repository. Record each one here when it is done.

## App identity

| Item | Value |
| --- | --- |
| App name | Pitwall Guru |
| Domain | pitwall.guru |
| iOS bundle ID / Android package | `dev.huelin.pitwallguru` |
| Apple Team ID | `P46W22T3X8` |
| Deep-link scheme | `pitwallguru://` |

## Done

| Date | Where | What |
| --- | --- | --- |
| 2026-12-10 | Apple Developer → Identifiers | App ID `dev.huelin.pitwallguru` ("Pitwall Guru") with Push Notifications and Sign in with Apple (primary App ID). |
| 2026-12-10 | Firebase | Project `pitwall-guru` (Google Analytics and Gemini off). Android app and Apple app registered for `dev.huelin.pitwallguru`. |
| 2026-12-10 | Google Cloud `pitwall-guru` → Google Auth Platform | Branding "Pitwall Guru", audience External (still in **testing**: only listed test users can sign in). |
| 2026-12-10 | Google Cloud `pitwall-guru` → Clients | iOS client `382282955392-gqsh8v86eecgv8un4auvv3fhbe2tue90.apps.googleusercontent.com` (bundle `dev.huelin.pitwallguru`, team `P46W22T3X8`). Web client "Pitwall Guru Web (server)" `382282955392-9uokcpui9tieqfr4luv6j8d0opibuss6.apps.googleusercontent.com`. The web client secret lives only in the console. |

## Still to do before the first store build

- [ ] **APNs key**: Apple Developer → Keys → create a key with Apple Push Notifications service (and Sign in with Apple if a server-side Apple flow is added). Download the `.p8` once and store it as a secret. Set `APNS_KEY_ID`, `APNS_TEAM_ID=P46W22T3X8` and the key on the server.
- [ ] **Android OAuth client**: needs the signing certificate SHA-1. Create it after EAS generates the Android keystore (`eas credentials`), and a second one with the Play App Signing SHA-1 once the app exists in the Play Console.
- [ ] **Firebase config files**: download `google-services.json` (Android) and `GoogleService-Info.plist` (iOS) from Firebase project settings when FCM is wired into the build.
- [ ] **FCM server credentials**: Firebase → Project settings → Service accounts → generate a private key. Store it as `FIREBASE_CREDENTIALS_JSON` on the server, never in git.
- [ ] **Server environment**: `APNS_BUNDLE_ID=dev.huelin.pitwallguru`, `APPLE_CLIENT_ID=dev.huelin.pitwallguru`, `GOOGLE_CLIENT_ID` (see the audience note below).
- [ ] **Google sign-in audience**: the backend accepts one `GOOGLE_CLIENT_ID`, but ID tokens from iOS carry the iOS client ID and those from Android the Android client ID. The verifier must accept a list of client IDs.
- [ ] **Publish the OAuth consent screen** (Google Auth Platform → Audience → Publish app) before launch. Only basic scopes are used, so no Google verification is needed.
- [ ] **Play Console**: create the app "Pitwall Guru" with package `dev.huelin.pitwallguru`.
- [ ] **App Store Connect**: create the app record for bundle `dev.huelin.pitwallguru`.
- [ ] **Mailboxes and pages**: `support@`, `privacy@` and `reviewer@pitwall.guru`; `pitwall.guru/privacy` and `/support`.
