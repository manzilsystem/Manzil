#!/bin/bash
set -u
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
API=https://api.github.com/repos/manzilsystem/Manzil
RUN=48906253748
echo "== rerun failed jobs of $RUN"
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" \
  "$API/actions/runs/$RUN/rerun-failed-jobs" -o /tmp/rerun.json -w "%{http_code}\n"
head -c 300 /tmp/rerun.json
