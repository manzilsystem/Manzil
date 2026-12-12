#!/bin/bash
set -u
cd /downloads/manzil || exit 1
PORT=8128 ROOT=/downloads/manzil node /tmp/serve2.cjs >/dev/null 2>&1 &
S=$!
sleep 3
echo "== timeline with style.css available"
node timeline.cjs "http://127.0.0.1:8128/index.html" 2>&1 | tail -6
kill $S >/dev/null 2>&1
