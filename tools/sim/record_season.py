#!/usr/bin/env python3
"""Record a finished F1 season from Jolpica as a replay fixture for the season simulation.

Usage: python3 tools/sim/record_season.py 2026 > pitwall-api/src/main/resources/sim/2026.json

Keeps only the fields the app reads, in Jolpica's own shape, so the replay feed
parses them with the same DTOs as the live client.
"""
import json
import sys
import time
import urllib.request

BASE = "https://api.jolpi.ca/ergast/f1"


def get(path):
    for attempt in range(5):
        try:
            with urllib.request.urlopen(f"{BASE}/{path}", timeout=30) as r:
                time.sleep(0.6)  # Jolpica allows ~4 requests/second
                return json.load(r)["MRData"]
        except Exception:
            if attempt == 4:
                raise
            time.sleep(2 * (attempt + 1))


def when(obj):
    return {"date": obj["date"], "time": obj.get("time")} if obj else None


def result(r):
    out = {"position": r.get("position"), "Driver": {"code": r["Driver"].get("code")}}
    if "positionText" in r:
        out["positionText"] = r["positionText"]
    if "status" in r:
        out["status"] = r["status"]
    if r.get("FastestLap", {}).get("rank"):
        out["FastestLap"] = {"rank": r["FastestLap"]["rank"]}
    return out


def session_results(season, rnd, path, key):
    races = get(f"{season}/{rnd}/{path}.json?limit=100")["RaceTable"]["Races"]
    return [result(r) for r in races[0][key]] if races else []


def main(season):
    races = []
    results = {}
    for r in get(f"{season}.json?limit=100")["RaceTable"]["Races"]:
        race = {
            "round": r["round"],
            "raceName": r["raceName"],
            "Circuit": {
                "circuitName": r["Circuit"]["circuitName"],
                "Location": {
                    "locality": r["Circuit"]["Location"].get("locality"),
                    "country": r["Circuit"]["Location"]["country"],
                },
            },
            "date": r["date"],
            "time": r.get("time"),
            "Qualifying": when(r.get("Qualifying")),
        }
        if "Sprint" in r:
            race["Sprint"] = when(r["Sprint"])
            race["SprintQualifying"] = when(r.get("SprintQualifying") or r.get("SprintShootout"))
        races.append(race)
        rnd = r["round"]
        results[rnd] = {
            "qualifying": session_results(season, rnd, "qualifying", "QualifyingResults"),
            "race": session_results(season, rnd, "results", "Results"),
        }
        if "Sprint" in r:
            results[rnd]["sprint"] = session_results(season, rnd, "sprint", "SprintResults")
        print(f"round {rnd}: {r['raceName']}", file=sys.stderr)

    drivers = [
        {k: d.get(k) for k in ("code", "permanentNumber", "givenName", "familyName", "nationality")}
        for d in get(f"{season}/drivers.json?limit=100")["DriverTable"]["Drivers"]
        if d.get("code")
    ]
    json.dump({"season": season, "races": races, "drivers": drivers, "results": results},
              sys.stdout, separators=(",", ":"))


if __name__ == "__main__":
    main(int(sys.argv[1]))
