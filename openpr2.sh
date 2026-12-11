#!/bin/bash
set -u
cd /downloads/manzil || exit 1
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
jq -n --arg t "perf: inline critical CSS in the document" \
      --arg h "perf/inline-critical-css" \
      --arg b "$(cat pr-body-inline.md)" \
      --arg base "main" \
      '{title:$t, head:$h, base:$base, body:$b}' > /tmp/pr2.json
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/manzilsystem/Manzil/pulls -d @/tmp/pr2.json | jq -r '.html_url // .message'
