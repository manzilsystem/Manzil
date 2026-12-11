#!/bin/bash
set -u
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
API=https://api.github.com/repos/manzilsystem/Manzil
echo "== is css/style-critical.css tracked on main?"
curl -s -H "Authorization: Bearer $TOKEN" "$API/contents/css/style-critical.css?ref=main" | jq -r '.name // .message'
echo "== does main index.html carry an inline style block?"
curl -s -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github.raw" "$API/contents/index.html?ref=main" -o /tmp/main_index.html
wc -c /tmp/main_index.html
grep -c '<style>' /tmp/main_index.html || true
grep -o 'href="css/style.css[^>]*' /tmp/main_index.html | head -1
echo "== recent main commits"
curl -s -H "Authorization: Bearer $TOKEN" "$API/commits?per_page=4" | jq -r '.[] | .sha[0:7] + " " + (.commit.message | split("\n")[0] | .[0:70])'
