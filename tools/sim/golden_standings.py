#!/usr/bin/env python3
"""Expected scores for FullSeasonReplayIntegrationTest (#193), computed independently
of the Java scoring code from the recorded season and the league default rules.

Usage: python3 tools/sim/golden_standings.py 2026 > pitwall-api/src/test/resources/sim/golden-2026.json

Players (fixed predictions, no bonus bets):
  perfect  predicts each session's real top 10
  grid     predicts the qualifying top 10 for both sprint and race
  static   predicts round 1's race top 10 for every session
Default rules (as ProximityScoreEngine): depth 10; exact 10 points; 1 off 7;
2 off 2 (even if the driver finished 11th or 12th); otherwise 1 if the driver
finished in the top 10; not classified (retired, disqualified, withdrawn) 0.
Sessions amended in <season>-edits.json are scored on the amended results
(predictions were made before the race, so they stay the same); a CANCELLED
session scores 0 and a HALF_POINTS one half, rounded down.
"""
import json
import os
import sys

DEPTH, EXACT, TIERS, IN_RANGE = 10, 10, [(1, 7), (2, 2)], 1


def classified(results):
    rows = [r for r in results if (r.get("positionText") or "").isdigit()]
    return [r["Driver"]["code"] for r in sorted(rows, key=lambda r: int(r["position"]))]


def top10(results):
    return [r["Driver"]["code"] for r in sorted(results, key=lambda r: int(r["position"]))][:10]


def score(predicted, actual):
    pos = {code: i + 1 for i, code in enumerate(actual)}
    total = 0
    for i, code in enumerate(predicted[:DEPTH]):
        a = pos.get(code)
        if a is None:
            continue
        off = abs(a - (i + 1))
        if off == 0:
            total += EXACT
            continue
        tier = min((t for t in TIERS if off <= t[0]), default=None, key=lambda t: t[0])
        if tier:
            total += tier[1]
        elif a <= DEPTH:
            total += IN_RANGE
    return total


def main(season):
    root = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "..")
    with open(os.path.join(root, f"pitwall-api/src/main/resources/sim/{season}.json")) as f:
        data = json.load(f)
    results = data["results"]
    edits_path = os.path.join(root, f"pitwall-api/src/main/resources/sim/{season}-edits.json")
    edits = json.load(open(edits_path))["edits"] if os.path.exists(edits_path) else {}
    static = top10(results["1"]["race"])
    players = {"perfect": {}, "grid": {}, "static": {}}
    predictions = {"perfect": {}, "grid": {}, "static": {}}
    for race in data["races"]:
        rnd = race["round"]
        race_id = f"{season}-{int(rnd):02d}"
        quali = top10(results[rnd]["qualifying"])
        sessions = ["race"] + (["sprint"] if "Sprint" in race else [])
        for s in sessions:
            key = f"{race_id}/{s.upper()}"
            # Scores end on the stewards' final word: amended results where there are some.
            final = edits.get(rnd, {}).get(s, {}).get("amended") or results[rnd][s]
            actual = classified(final)
            picks = {"perfect": top10(results[rnd][s]), "grid": quali, "static": static}
            ruling = edits.get(rnd, {}).get(s, {}).get("ruling")
            for p, pick in picks.items():
                predictions[p][key] = pick
                points = score(pick, actual)
                if ruling == "CANCELLED":
                    points = 0                   # scored, marked cancelled, worth nothing
                elif ruling == "HALF_POINTS":
                    points = points // 2         # all points halved, rounded down
                players[p][key] = points
    out = {
        "season": season,
        "predictions": predictions,
        "scores": players,
        "totals": {p: sum(v.values()) for p, v in players.items()},
    }
    json.dump(out, sys.stdout, indent=1, sort_keys=True)


if __name__ == "__main__":
    main(int(sys.argv[1]))
