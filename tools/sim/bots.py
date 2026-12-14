#!/usr/bin/env python3
"""Bot players for a season simulation (#191).

Registers fake users, puts them in a few public leagues and has them predict
every session (with the odd bonus bet), so a simulated season ends with full
standings next to the real testers. Runs only against an API in simulation
mode: it first calls /sim/state and stops if that fails (production has no /sim).
Moving the clock (`season`) needs a sim admin.

    export PITWALL_API=http://localhost:8080
    export PITWALL_EMAIL=you@example.com PITWALL_PASSWORD=...   # a sim admin (see docs/SIMULATION.md)
    export PITWALL_BOT_PASSWORD=...                              # password for every bot account

    tools/sim/bots.py setup --bots 50 --leagues 4   # register bots, create and join leagues
    tools/sim/bots.py predict                       # bots predict the next race weekend
    tools/sim/bots.py season                        # predict, advance the clock, repeat to the end
    tools/sim/bots.py watch                         # predict whenever someone else moves the clock

Uses only the Python standard library.
"""
import argparse
import hashlib
import json
import os
import random
import sys
import time
import urllib.error
import urllib.parse
import urllib.request

API = os.environ.get("PITWALL_API", "http://localhost:8080").rstrip("/")
BOT_DOMAIN = "bots.pitwall.invalid"
LEAGUE_PREFIX = "Sim League"
PICKS = 10


class ApiError(Exception):
    def __init__(self, status, body):
        super().__init__(f"HTTP {status}: {body[:200]}")
        self.status = status


class Account:
    """Signed-in user. Access tokens last 15 minutes of real time, so call() logs in again on a 401."""

    def __init__(self, email, password, username=None):
        self.email, self.password, self.username = email, password, username
        self.token = None
        self.login()

    def login(self):
        try:
            self.token = request("POST", "/auth/login", body={"email": self.email,
                                                               "password": self.password})["accessToken"]
        except ApiError as e:
            if e.status != 401 or not self.username:
                raise
            try:                                   # a bot's first run: register it
                self.token = request("POST", "/auth/register", body={
                    "email": self.email, "username": self.username, "password": self.password})["accessToken"]
            except ApiError as conflict:
                if conflict.status == 409:
                    sys.exit(f"{self.email} exists with another password: use the PITWALL_BOT_PASSWORD "
                             "it was created with, or a fresh database")
                raise


def request(method, path, token=None, body=None, query=None):
    """One HTTP call, retried with backoff on network errors, 429 and 5xx."""
    url = API + path + ("?" + urllib.parse.urlencode(query) if query else "")
    data = json.dumps(body).encode() if body is not None else None
    for attempt in range(5):
        req = urllib.request.Request(url, data=data, method=method)
        req.add_header("Accept", "application/json")
        if data is not None:
            req.add_header("Content-Type", "application/json")
        if token:
            req.add_header("Authorization", f"Bearer {token}")
        try:
            with urllib.request.urlopen(req, timeout=30) as resp:
                raw = resp.read().decode()
                return json.loads(raw) if raw else None
        except urllib.error.HTTPError as e:
            if (e.code == 429 or e.code >= 500) and attempt < 4:
                wait = e.headers.get("Retry-After")
                time.sleep(float(wait) if wait and wait.isdigit() else 2 ** attempt)
                continue
            raise ApiError(e.code, e.read().decode(errors="replace")) from None
        except urllib.error.URLError:
            if attempt == 4:
                raise
            time.sleep(2 ** attempt)


def call(method, path, account=None, body=None, query=None):
    """An API call as an account, logging in again once if its token has expired."""
    try:
        return request(method, path, account.token if account else None, body, query)
    except ApiError as e:
        if e.status != 401 or account is None:
            raise
        account.login()
        return request(method, path, account.token, body, query)


def env(name):
    value = os.environ.get(name)
    if not value:
        sys.exit(f"set {name}")
    return value


def admin_account():
    email = env("PITWALL_EMAIL")
    # An admin on the bots' own domain (the test site's) signs itself up on first use.
    username = email.split("@")[0] if email.endswith("@" + BOT_DOMAIN) else None
    try:
        return Account(email, env("PITWALL_PASSWORD"), username=username)
    except urllib.error.URLError as e:
        sys.exit(f"cannot reach {API}: {e.reason}")


def require_simulation(admin):
    """Refuse to touch an API that is not in simulation mode (production has no /sim)."""
    try:
        return call("GET", "/sim/state", admin)
    except ApiError as e:
        sys.exit(f"{API} is not running a simulation you can control ({e}); bots only run against a sim.")
    except urllib.error.URLError as e:
        sys.exit(f"cannot reach {API}: {e.reason}")


def bot_email(n):
    return f"bot{n:03d}@{BOT_DOMAIN}"


def bot_login(n):
    """Log a bot in, registering it on first use. Returns (user id, account)."""
    account = Account(bot_email(n), env("PITWALL_BOT_PASSWORD"), username=f"bot{n:03d}")
    return call("GET", "/auth/me", account)["id"], account


def bots(count):
    return [(n,) + bot_login(n) for n in range(1, count + 1)]


# --- setup --------------------------------------------------------------------

def setup(args):
    admin = admin_account()
    require_simulation(admin)
    players = bots(args.bots)
    public = {lg["name"]: lg for lg in call("GET", "/leagues", players[0][2])}
    for i, (n, user_id, account) in enumerate(players):
        name = f"{LEAGUE_PREFIX} {chr(ord('A') + i % args.leagues)}"
        mine = {lg["name"] for lg in call("GET", "/leagues/mine", account)}
        if name in mine:
            continue
        if name not in public:
            try:
                public[name] = call("POST", "/leagues", account, {"name": name, "visibility": "PUBLIC"})
            except ApiError as e:
                if e.status == 409:
                    sys.exit(f'a private league is already called "{name}"; rename it or use a fresh database')
                raise
        else:
            call("POST", f"/leagues/{public[name]['id']}/join", account, {})
    for name in sorted(n for n in public if n.startswith(LEAGUE_PREFIX)):
        league = call("GET", f"/leagues/{public[name]['id']}", players[0][2])
        print(f"{name}: {league['memberCount']} members  (join it in the app to play against the bots)")


# --- predictions --------------------------------------------------------------

def rng_for(*parts):
    """A random generator seeded by the parts, so a re-run makes the same choices."""
    return random.Random(hashlib.sha256("/".join(map(str, parts)).encode()).hexdigest())


def form(account, race, drivers):
    """Driver codes, best first: the last race's finishing order, then the rest of the grid."""
    order = []
    if race["round"] > 1:
        calendar = call("GET", f"/f1/calendar/{race['season']}", account)["races"]
        previous = next((r for r in calendar if r["round"] == race["round"] - 1), None)
        if previous:
            results = call("GET", f"/f1/races/{previous['id']}/results", account, query={"sessionType": "RACE"})
            order = [r["driverCode"] for r in sorted(results, key=lambda r: r.get("position") or 99)
                     if r.get("driverCode")]
    return order + [d["code"] for d in drivers if d["code"] not in order]


def picks_for(n, race_id, session, base):
    """A bot's top 10: the form guide shuffled by its own amount of noise."""
    rng = rng_for(n, race_id, session)
    noise = 1.5 + (n % 7)                       # bot 7 is sharp, bot 13 guesses wildly
    ranked = sorted(base, key=lambda code: base.index(code) + rng.gauss(0, noise))
    return ranked[:PICKS]


def maybe_bet(n, account, race_id, session, picks):
    rng = rng_for(n, race_id, session, "bet")
    if rng.random() > 0.35:
        return
    bet_type, value = rng.choice([("FASTEST_LAP", picks[0]), ("DNF_DSQ_DNS", picks[-1]),
                                  ("SC_DEPLOYED", rng.choice(["true", "false"]))])
    try:
        call("POST", f"/predictions/{race_id}/bets", account, {"betType": bet_type, "stake": rng.randint(1, 5),
                                                             "betValue": value},
             query={"sessionType": session})
    except ApiError as e:
        print(f"  bot{n:03d} bet on {race_id} {session} refused: {e}", file=sys.stderr)


def predict(players):
    """Every bot that has not yet predicted the next weekend does so (about 1 in 10 skips a weekend)."""
    account = players[0][2]
    try:
        race = call("GET", "/f1/races/next", account)
    except ApiError as e:
        if e.status == 404:
            return 0
        raise
    drivers = call("GET", "/f1/drivers", account, query={"season": race["season"]})
    if not drivers:
        return 0
    base = form(account, race, drivers)
    sessions = ["SPRINT", "RACE"] if race.get("sprintWeekend") else ["RACE"]
    made = 0
    for n, _, bot in players:
        if rng_for(n, race["id"], "skip").random() < 0.1:
            continue
        for session in sessions:
            try:
                call("GET", f"/predictions/{race['id']}", bot, query={"sessionType": session})
                continue                               # already predicted
            except ApiError as e:
                if e.status != 404:
                    raise
            picks = picks_for(n, race["id"], session, base)
            try:
                call("POST", f"/predictions/{race['id']}", bot,
                     {"rankedDriverCodes": picks, "sessionType": session})
            except ApiError as e:
                if e.status == 409:                    # closed (deadline passed)
                    continue
                raise
            made += 1
            maybe_bet(n, bot, race["id"], session, picks)
    if made:
        print(f"{race['id']} {race['name']}: {made} predictions")
    return made


def predict_once(args):
    require_simulation(admin_account())
    predict(bots(args.bots))


def season(args):
    admin = admin_account()
    state = require_simulation(admin)
    players = bots(args.bots)
    while state.get("next"):
        predict(players)
        state = call("POST", "/sim/advance", admin)
        nxt = state.get("next") or {}
        print(f"clock {state['now']}  next: {nxt.get('raceName', '-')} {nxt.get('session', '')} {nxt.get('what', '')}")
        time.sleep(args.pause)
    print("season finished")


def watch(args):
    admin = admin_account()
    state = require_simulation(admin)
    players = bots(args.bots)
    last = None
    while state.get("next"):
        if state["now"] != last:
            predict(players)
            last = state["now"]
        time.sleep(args.poll)
        state = call("GET", "/sim/state", admin)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    common = argparse.ArgumentParser(add_help=False)
    common.add_argument("--bots", type=int, default=50, help="number of bots (default 50)")
    sub = parser.add_subparsers(dest="command", required=True)
    p = sub.add_parser("setup", parents=[common], help="register bots and put them in leagues")
    p.add_argument("--leagues", type=int, default=4)
    p.set_defaults(run=setup)
    sub.add_parser("predict", parents=[common], help="predict the next weekend once").set_defaults(run=predict_once)
    p = sub.add_parser("season", parents=[common], help="predict and advance until the season ends")
    p.add_argument("--pause", type=float, default=2.0, help="seconds between steps, so scoring can finish")
    p.set_defaults(run=season)
    p = sub.add_parser("watch", parents=[common], help="predict whenever the clock moves")
    p.add_argument("--poll", type=float, default=10.0)
    p.set_defaults(run=watch)
    args = parser.parse_args()
    if not 1 <= args.bots <= 500:
        sys.exit("--bots must be between 1 and 500")
    args.run(args)


if __name__ == "__main__":
    main()
