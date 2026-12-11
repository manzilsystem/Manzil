#!/bin/bash
# bisect the desktop main-thread regression across the merges that landed after 2b3f080acd
set -u
WT=/tmp/manzil-bisect
OUT=/tmp/bisect-results.txt
: > "$OUT"
rm -rf "$WT"
cd /downloads/manzil || exit 1
git worktree prune
git worktree add -f "$WT" 48a62fa >/dev/null 2>&1

for C in 48a62fa 4493272 dc384d3 922a9f8 db5cdf7; do
  cd "$WT" || exit 1
  git checkout -f "$C" >/dev/null 2>&1
  node scripts/build-index.mjs >/dev/null 2>&1 || { echo "$C BUILD FAILED" >> "$OUT"; continue; }
  PORT=8129 ROOT="$WT" node /tmp/serve2.cjs >/dev/null 2>&1 &
  SRV=$!
  sleep 2
  for i in 1 2 3; do
    npx --no-install lighthouse "http://127.0.0.1:8129/index.html" --quiet --output=json \
      --output-path=/tmp/bis-$C-$i.json --chrome-flags="--headless --no-sandbox" \
      --form-factor=desktop --screenEmulation.mobile=false --screenEmulation.width=1440 \
      --screenEmulation.height=900 --throttling-method=provided >/dev/null 2>&1
  done
  echo "== $C $(git log -1 --format=%s | cut -c1-60)" >> "$OUT"
  for f in /tmp/bis-$C-*.json; do
    jq -r '[.audits["first-contentful-paint"].numericValue, .audits["largest-contentful-paint"].numericValue, .audits["mainthread-work-breakdown"].numericValue, .audits["bootup-time"].numericValue, .categories.performance.score] | @tsv' "$f" >> "$OUT"
  done
  kill $SRV >/dev/null 2>&1
  sleep 1
done
cat "$OUT"
