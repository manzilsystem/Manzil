#!/bin/bash
# run the comparison matrix for one or two combos in the background and poll
cd /downloads/manzil || exit 1
COMBOS="${1:-768:dark,768:light}"
pkill -f cmp2.cjs >/dev/null 2>&1
pkill -f serve2.cjs >/dev/null 2>&1
sleep 1
setsid nohup node cmp2.cjs "$COMBOS" > /tmp/batch.out 2>&1 < /dev/null &
sleep "${2:-100}"
grep -E 'PLAIN|BLOCKED-style-login' /tmp/cmp2.log | tail -8
