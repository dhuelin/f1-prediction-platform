#!/usr/bin/env python3
"""Checks mobile/store/listing.json against store character limits and banned words."""
import json, re, sys, pathlib

listing = json.loads((pathlib.Path(__file__).resolve().parent.parent / "store" / "listing.json").read_text())
BANNED = re.compile(r"\bF1\b|Formula ?(1|One)|Grand Prix", re.I)
errors = []
for locale, stores in listing["locales"].items():
    for store, fields in stores.items():
        for field, text in fields.items():
            limit = listing["limits"].get(f"{store}.{field}")
            if limit and len(text) > limit:
                errors.append(f"{locale} {store}.{field}: {len(text)} > {limit}")
            # The disclaimer is the one allowed mention of the Formula 1 companies.
            if BANNED.search(text.replace("the Formula 1 companies", "")):
                errors.append(f"{locale} {store}.{field}: uses a Formula 1 trademark")
            print(f"{locale} {store}.{field}: {len(text)}" + (f"/{limit}" if limit else ""))
if errors:
    print("\n".join(errors), file=sys.stderr)
    sys.exit(1)
