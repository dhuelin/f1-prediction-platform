# Season simulation

Plays a whole recorded F1 season (2026) through the real backend on a movable
clock, so deadlines, locking, results, scoring, standings and notifications can
be tested without waiting for race weekends. Issues #189 to #194.

## How it works

- The `sim` Spring profile (`SPRING_PROFILES_ACTIVE=sim`) swaps the system
  clock for a `SimulationClock` and the live Jolpica feed for `ReplayF1Feed`,
  which serves `pitwall-api/src/main/resources/sim/2026.json`. A session's
  results only appear once the simulated clock has passed it.
- The profile refuses to start with `APNS_PRODUCTION=true`, has no live
  Jolpica client, and production nginx does not route `/sim`.
- The clock position is saved in `sim_state` (V18), so a restart resumes the replay.

## Edge-case weekends

`pitwall-api/src/main/resources/sim/2026-edits.json` (#192) adds the weekends
that break apps to the recorded season. Each is in the full-season CI test
(`FullSeasonReplayIntegrationTest`, expected scores from
`tools/sim/golden_standings.py`) and runs in a local simulation too.

| Round | What happens | Expected |
|-------|--------------|----------|
| 3 race | 3 h after the results, PIA gets a penalty (P2 to P6) and GAS is disqualified | whole session re-scored on the new order |
| 6 race | Cancelled; the owner rules it 30 min after the start | predictions kept, scored 0 and marked cancelled |
| 8 race | Results published 20 h late | ingestion keeps polling, scores them when they come |
| 9 sprint | HAM disqualified 2 h after the results | sprint re-scored |
| 11 on | A player joins the league mid-season | scores from round 11 only, in the standings |
| 13 | A prediction 1 s before qualifying starts, another 1 s after | first accepted, second refused |
| 14 race | Red flag, ended early; the owner rules it half points after the results | every score halved, rounded down |

Sprint weekends are covered by every sprint round. Rulings use the same code as
the owner's switch (`POST /f1/admin/races/{raceId}/ruling`, see DEPLOYMENT.md).

## Run it locally

```bash
docker compose -f docker-compose.yml -f docker-compose.dev.yml down -v   # fresh database
PITWALL_SIM_ADMINS=<your user id> docker compose -f docker-compose.yml \
  -f docker-compose.dev.yml -f docker-compose.sim.yml up
```

Sign up in the web app (http://localhost:3000) and get your user id with
`tools/sim/simctl.sh whoami`; put it in `PITWALL_SIM_ADMINS` and restart the
API. Create a league, predict, then drive the season:

```bash
export PITWALL_EMAIL=you@example.com PITWALL_PASSWORD=...
tools/sim/simctl.sh state            # clock and next milestone
tools/sim/simctl.sh advance          # next session start or results
tools/sim/simctl.sh clock 2026-07-01T00:00:00Z   # forward only; every session on the way is closed
tools/sim/simctl.sh auto 600         # one step every 10 minutes; auto 0 stops
```

Milestones are each session's start (predictions close), its results (scoring
runs) and, for sprint qualifying, its close (sprint predictions lock). The clock
only moves forward; to replay from the start, use a fresh database.

## On the test site

https://test.pitwall.guru runs the simulation for anyone to click through
(`deploy-test.yml`, on every push to `dev` that changes the app, or by hand).
It is `dev` with the `sim` profile on the server's test stack, its own
database, 30 bot players in "Sim League A" to "C", and a web build with a
simulation bar (`VITE_SIM=true`): the simulated time, the next milestone,
**Next step** and **Step every 60 s**. The web app follows the server's clock,
so countdowns and locks read as on a real weekend.

- Sign up there with `reviewer@pitwall.guru`: that account may move the
  clock (`PITWALL_SIM_ADMIN_EMAILS`). Anyone else signed in sees the clock
  but cannot move it. The check is by address, not by verified address, so
  sign up soon after a deploy or reset; if someone else took it, reset.
- The web app's `Date.now()` follows the simulated clock (`lib/clock.ts`).
  Every clock step reloads the page for everyone on the site, so a
  half-filled prediction is lost when someone steps.
- **Phone app:** tap the version line seven times (sign-in screen or Profile)
  to turn on debug mode, and pick *Test season* under *Server* (*Production*
  goes back). Switching while signed in signs you out first. Builds
  for the stores (a version tag, or a manual Android run with track *closed*)
  have no such switch (`EXPO_PUBLIC_INTERNAL_BUILD`, #388); nightly and other
  manual builds do.
  The app then shows the same simulation bar and follows the simulated clock. Locally,
  `EXPO_PUBLIC_API_BASE_URL=https://test.pitwall.guru npx expo start` in
  `mobile/` does the same without the switch (`mobile/src/lib/server.ts`).
- To play the season again, run **Deploy Test Site** with *reset season*
  ticked. It backs up and drops the test database; accounts go with it.
- The stack is always on (about 1.25 GB next to production's 2 GB). Bots
  exit when the season ends.
- One-time setup outside the repo: a proxied DNS record `test` to the server
  in Cloudflare, and `nginx-test.conf` installed as root (the deploy user
  cannot sudo).

## Bot players

`tools/sim/bots.py` (#191, Python standard library only) fills the simulation
with fake players so leagues look like a real season. It only runs when the
API answers `/sim/state` for the sim admin, so it cannot touch production.

```bash
export PITWALL_API=http://localhost:8080                     # the default
export PITWALL_EMAIL=you@example.com PITWALL_PASSWORD=...   # the sim admin
export PITWALL_BOT_PASSWORD=...                              # shared by every bot account
tools/sim/bots.py setup --bots 50 --leagues 4   # bot001..bot050 in "Sim League A".."D" (public)
tools/sim/bots.py season                        # bots predict, clock advances, to the end of the season
```

Join a "Sim League" in the app to play against them. Each bot ranks the
drivers from the last race's order plus its own amount of noise, skips about
one weekend in ten and places a small bonus bet about a third of the time; the
choices are seeded, so a re-run makes the same ones. Instead of `season`, run
`tools/sim/bots.py watch` next to `simctl.sh auto 600` to step at your own pace
(bots predict whenever the clock moves), or `predict` for one weekend. A full
season with 50 bots took under 3 minutes locally and ended with every session
scored in all four leagues. Bots sign up with addresses on the reserved
`bots.pitwall.invalid` domain, so run the sim without real SMTP settings or
expect one bounced verification mail per bot.

## Record another season

```bash
python3 tools/sim/record_season.py 2027 > pitwall-api/src/main/resources/sim/2027.json
```

then set `PITWALL_SIM_SEASON=2027`.
