#!/bin/bash
# measure the deployed release with no cache-buster: mobile 390 throttled, desktop 1440 unthrottled
set -u
URL="https://manzilsystem.github.io/Manzil/"
for I in 1 2 3; do
  npx --no-install lighthouse "$URL" --quiet --output=json --output-path="/tmp/live-inl-m390-$I.json" \
    --chrome-flags="--headless --no-sandbox" --form-factor=mobile --screenEmulation.mobile=true \
    --screenEmulation.width=390 --screenEmulation.height=844 --throttling-method=simulate >/dev/null 2>&1
done
for I in 1 2 3; do
  npx --no-install lighthouse "$URL" --quiet --output=json --output-path="/tmp/live-inl-d1440-$I.json" \
    --chrome-flags="--headless --no-sandbox" --form-factor=desktop --screenEmulation.mobile=false \
    --screenEmulation.width=1440 --screenEmulation.height=900 --throttling-method=provided >/dev/null 2>&1
done
echo "== mobile 390 (fcp lcp tbt weight perf)"
for F in /tmp/live-inl-m390-*.json; do
  jq -r '[.audits["first-contentful-paint"].numericValue, .audits["largest-contentful-paint"].numericValue, .audits["total-blocking-time"].numericValue, .audits["total-byte-weight"].numericValue, .categories.performance.score] | @tsv' "$F"
done
echo "== desktop 1440"
for F in /tmp/live-inl-d1440-*.json; do
  jq -r '[.audits["first-contentful-paint"].numericValue, .audits["largest-contentful-paint"].numericValue, .audits["total-blocking-time"].numericValue, .categories.performance.score] | @tsv' "$F"
done
