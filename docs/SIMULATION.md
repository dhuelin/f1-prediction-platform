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

The simulation runs locally. Running it on test.pitwall.guru would need the
test stack kept running (it only runs for the deploy smoke test today), so
`/sim` is not routed there.

## Record another season

```bash
python3 tools/sim/record_season.py 2027 > pitwall-api/src/main/resources/sim/2027.json
```

then set `PITWALL_SIM_SEASON=2027`.
