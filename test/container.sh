#!/bin/sh
# Runs the standard compose setup in a scratch folder. Checks that charts land in a plain
# data folder and survive a restart and a rebuilt container.
set -eu
WORK=$(mktemp -d) URL=http://localhost:18090
cp -r "$(dirname "$0")/.." "$WORK/app"; cd "$WORK/app"; rm -rf data
sed -i 's/8090:8090/18090:8090/; s/image: .*/image: flowcharted-test/' docker-compose.yaml # this code, not the published image
build() { docker build -q -t flowcharted-test . >/dev/null; }
dc() { docker compose -p flowcharted-test "$@"; }
trap 'dc down >/dev/null 2>&1; docker run --rm -v "$WORK:/w" node:26-alpine rm -rf /w/app; rmdir "$WORK"' EXIT
get() { curl -fsS --noproxy localhost "$@"; }
up() { for _ in 1 2 3 4 5 6 7 8 9 10; do get -o /dev/null $URL 2>/dev/null && return; sleep 1; done; dc logs; exit 1; }
ok() { echo "ok: $1"; }; bad() { echo "FAILED: $1"; exit 1; }
has() { get $URL/api/charts | grep -q Survivor && ok "$1" || bad "$1"; }

mkdir public/@eaDir; echo x > public/._app.js; chmod 600 public/app.js # what a NAS or a Mac can leave behind
[ ! -e data ]; { build && dc up -d >/dev/null 2>&1; } || bad "build and start"; up; ok "first start, with no data folder yet"
get $URL/guide.md | grep -q "^## Shortcuts" && ok "the image holds the guide" || bad "the image has no guide"
dc exec -T flowcharted grep -q '^Uid:.1000' /proc/1/status && ok "the app does not run as root" || bad "the app runs as root"
get -X POST -H 'Content-Type: application/json' -d '{"name":"Survivor"}' $URL/api/charts >/dev/null
grep -q Survivor data/charts/*.json && ok "chart is a file in ./data/charts" || bad "chart is not in ./data/charts"
S=$(date +%s); dc restart >/dev/null 2>&1; up; has "chart survives a restart"; [ $(($(date +%s) - S)) -lt 8 ] && ok "stops promptly" || bad "slow to stop"
dc down >/dev/null 2>&1; build; dc up -d --force-recreate >/dev/null 2>&1; up; has "chart survives a rebuilt container"
