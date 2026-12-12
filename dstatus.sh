#!/bin/bash
set -u
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
curl -s -H "Authorization: Bearer $TOKEN" \
  "https://api.github.com/repos/manzilsystem/Manzil/actions/runs?per_page=6&branch=main" \
  | jq -r '.workflow_runs[] | .name + " | " + .status + " | " + (.conclusion // "-") + " | " + .head_sha[0:7]'
echo "--- live"
curl -s "https://manzilsystem.github.io/Manzil/index.html" -o /tmp/live_now.html
echo "bytes $(wc -c < /tmp/live_now.html)"
echo "paused: $(grep -c 'animation-play-state' /tmp/live_now.html || true)"
echo "release: $(curl -s https://manzilsystem.github.io/Manzil/version.json | jq -r .release)"
