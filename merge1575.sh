#!/bin/bash
set -u
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/manzilsystem/Manzil/pulls/1575/merge \
  -d '{"merge_method":"squash","commit_title":"perf: inline the critical stylesheet in the document (#1575)"}' \
  | jq -r '(.merged|tostring) + " " + (.sha // .message)'
