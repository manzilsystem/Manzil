#!/bin/bash
set -u
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
curl -s -X PUT -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/manzilsystem/Manzil/pulls/1580/merge \
  -d '{"merge_method":"squash","commit_title":"fix(ui): splash stays until the login screen is ready (#1580)"}' \
  | jq -r '(.merged|tostring) + " " + (.sha // .message)'
