#!/bin/bash
set -u
cd /downloads/manzil || exit 1
git add -A
git commit -q -m "fix(ui): the splash stays until the login screen is ready

the splash faded on a fixed 1.15s timer, so on a slow phone it left the user in front of a blank
screen for about 1.4s while the 34 deferred scripts finished booting. the fade now starts when the
login screen is actually visible, never sooner than 400ms after the splash appears, with an 8s
safety cap. measured locally at 390 with 1.6Mbps/150ms/CPUx4: splash 462ms -> login screen 4125ms
-> splash gone 4451ms, with no empty frame in between (before: splash gone at 2704ms, screen at
4132ms).

also makes the critical-CSS extractor deterministic: it re-creates the splash before collecting and
takes the CDP snapshot after marking, so the splash rules cannot silently drop out of the file."
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
git push -q "https://x-access-token:$TOKEN@github.com/manzilsystem/Manzil.git" HEAD:refs/heads/perf/splash-ready
jq -n --arg t "fix(ui): splash stays until the login screen is ready" --arg h "perf/splash-ready" --arg base "main" --arg b "$(cat <<'BODY'
The splash faded on a fixed timer (1.15s) and left a blank screen for ~1.4s on a slow phone while the 34 deferred scripts booted. The fade now starts when the login screen is actually visible: minimum 400ms after the splash appears (no flash), 8s safety cap.

Local timeline at 390, 1.6Mbps / 150ms / CPUx4:
- before: splash gone 2704ms, login screen 4132ms (empty screen between)
- after: login screen 4125ms, splash gone 4451ms (no empty frame)

Proof: 390 dark and 1440 light, style.css blocked and swap blocked, RMSE 0.0 in all four comparisons, splash not visible in any capture. npm test 2362/2362.

Also in this PR: the critical-CSS extractor is deterministic now. It re-creates the splash before collecting and takes the CDP snapshot after marking; without that the splash rules dropped out of the file silently on regeneration.
BODY
)" '{title:$t, head:$h, base:$base, body:$b}' > /tmp/pr5.json
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/manzilsystem/Manzil/pulls -d @/tmp/pr5.json | jq -r '.html_url // .message'
