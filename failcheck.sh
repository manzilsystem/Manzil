#!/bin/bash
set -u
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
API=https://api.github.com/repos/manzilsystem/Manzil
RUN=$(curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/runs?per_page=10&branch=main" | jq -r '.workflow_runs[] | select(.conclusion=="failure") | .id' | head -1)
echo "failed run: $RUN"
curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/runs/$RUN/jobs" | jq -r '.jobs[] | select(.conclusion=="failure") | .name'
echo "--- failed steps:"
curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/runs/$RUN/jobs" | jq -r '.jobs[] | select(.conclusion=="failure") | .steps[] | select(.conclusion=="failure") | .name'
