#!/bin/bash
# same-tree A/B: 8126 = external critical link (main), 8127 = inline critical (branch)
set -u
for P in 8126 8127; do
  for I in 1 2 3; do
    npx --no-install lighthouse "http://127.0.0.1:$P/index.html" --quiet --output=json \
      --output-path="/tmp/inl-$P-390-$I.json" --chrome-flags="--headless --no-sandbox" \
      --form-factor=mobile --screenEmulation.mobile=true --screenEmulation.width=390 \
      --screenEmulation.height=844 --throttling-method=simulate >/dev/null 2>&1
  done
done
for P in 8126 8127; do
  echo "port $P:"
  for F in /tmp/inl-$P-390-*.json; do
    jq -r '[.audits["first-contentful-paint"].numericValue, .audits["largest-contentful-paint"].numericValue, .audits["total-blocking-time"].numericValue, .categories.performance.score] | @tsv' "$F"
  done
done
