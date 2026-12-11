#!/bin/bash
set -u
cd /downloads/manzil || exit 1
git add -A
git commit -q -m "perf: preload the login logo, the element the phone paints last

the LCP element on mobile is icons/manzil-brand.svg, and nothing preloads it: it is discovered
only when the browser reaches the img deep in the document, so it lands after the splash clears.
a preload hint in the head asks for it at the same time as the fonts."
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
git push -q "https://x-access-token:$TOKEN@github.com/manzilsystem/Manzil.git" HEAD:refs/heads/perf/preload-login-logo
jq -n --arg t "perf: preload the login logo" --arg h "perf/preload-login-logo" --arg b "The mobile LCP element is icons/manzil-brand.svg and nothing preloads it, so it is discovered late and lands after the splash clears. This adds a preload hint in the head. npm test 2361/2361. Measured before/after on the deployed release with Lighthouse mobile 390 (Slow 4G, CPU x4, 3 runs, median)." --arg base "main" '{title:$t, head:$h, base:$base, body:$b}' > /tmp/pr3.json
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/manzilsystem/Manzil/pulls -d @/tmp/pr3.json | jq -r '.html_url // .message'
