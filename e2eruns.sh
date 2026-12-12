#!/bin/bash
set -u
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
API=https://api.github.com/repos/manzilsystem/Manzil
WID=$(curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/workflows" | jq -r '.workflows[] | select(.name=="multi-unit") | .id' | head -1)
echo "workflow id: $WID"
curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/workflows/$WID/runs?per_page=4" \
  | jq -r '.workflow_runs[] | .id|tostring' | while read -r R; do
  curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/runs/$R" \
    | jq -r '(.head_sha[0:7]) + " | run " + (.id|tostring) + " | attempt " + (.run_attempt|tostring) + " | " + .status + " | " + (.conclusion // "-")'
done
