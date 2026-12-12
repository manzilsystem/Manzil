#!/bin/bash
set -u
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
API=https://api.github.com/repos/manzilsystem/Manzil
curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/runs?per_page=8&branch=main" \
  | jq -r '.workflow_runs[] | .name + " | " + .head_sha[0:7] + " | attempt " + (.run_attempt|tostring) + " | " + .status + " | " + (.conclusion // "-")'
