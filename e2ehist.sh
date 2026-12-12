#!/bin/bash
set -u
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
API=https://api.github.com/repos/manzilsystem/Manzil
echo "== multi-unit workflow history (last 10 runs on main)"
curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/workflows" | jq -r '.workflows[] | select(.name|test("ulti")) | .id + " " + .name' | head -3
WID=$(curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/workflows" | jq -r '.workflows[] | select(.name|test("ulti")) | .id' | head -1)
curl -s -H "Authorization: Bearer $TOKEN" "$API/actions/workflows/$WID/runs?per_page=8" | jq -r '.workflow_runs[] | .head_sha[0:7] + " | " + .status + " | " + (.conclusion // "-") + " | " + .created_at'
