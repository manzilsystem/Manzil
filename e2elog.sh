#!/bin/bash
set -u
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
API=https://api.github.com/repos/manzilsystem/Manzil
RUN=48906253748
JOB=$(curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/runs/$RUN/jobs" | jq -r '.jobs[] | select(.conclusion=="failure") | .id' | head -1)
echo "job: $JOB"
curl -s -L -H "Authorization: Bearer $TOKEN" "$API/actions/jobs/$JOB/logs" -o /tmp/e2e.log
wc -l /tmp/e2e.log
grep -n -i -E 'fail|error|timeout|expect' /tmp/e2e.log | tail -20
