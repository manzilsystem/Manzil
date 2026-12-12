#!/bin/bash
set -u
cd /tmp/manzil-before || exit 1
git fetch -q origin
git checkout -f e3feffd >/dev/null 2>&1
node scripts/build-index.mjs >/dev/null 2>&1
cd /downloads/manzil || exit 1
node scripts/build-index.mjs >/dev/null 2>&1
PORT=8130 ROOT=/tmp/manzil-before node /tmp/serve2.cjs >/dev/null 2>&1 &
S1=$!
PORT=8131 ROOT=/downloads/manzil node /tmp/serve2.cjs >/dev/null 2>&1 &
S2=$!
sleep 3
for i in 1 2 3; do
  node /downloads/manzil/interactive.cjs "http://127.0.0.1:8130/index.html" 2>&1 | tail -1
done
for i in 1 2 3; do
  node /downloads/manzil/interactive.cjs "http://127.0.0.1:8131/index.html" 2>&1 | tail -1
done
kill $S1 $S2 >/dev/null 2>&1
