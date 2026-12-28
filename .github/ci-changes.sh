#!/usr/bin/env bash
# Which CI jobs does a change need (#404)? Reads changed file names from stdin and
# prints backend=, templates=, web= and mobile= lines for $GITHUB_OUTPUT.
# A file no rule knows runs everything, so a new folder is checked until it has one.
set -euo pipefail

backend=false templates=false web=false mobile=false
all() { backend=true templates=true web=true mobile=true; }

while IFS= read -r file; do
  case "$file" in
    '') ;;
    .github/ci-changes.sh | .github/workflows/ci.yml) all ;;
    web/*) web=true ;;
    mobile/*.md | mobile/docs/* | mobile/store/*) ;;
    mobile/*) mobile=true ;;
    VERSION) web=true mobile=true ;;
    pitwall-api/* | common/* | gradle/* | gradlew | gradlew.bat | build.gradle | settings.gradle) backend=true ;;
    docker-compose*.yml | infra/*) backend=true templates=true ;;
    .github/deploy/*) templates=true ;;
    # Checked by their own runs, or by nothing.
    .github/workflows/* | .github/dependabot.yml | docs/* | tools/* | perf/* | *.md | l10n.json | .gitignore) ;;
    *) echo "no rule for $file: running everything" >&2; all ;;
  esac
done

printf '%s=%s\n' backend "$backend" templates "$templates" web "$web" mobile "$mobile"
