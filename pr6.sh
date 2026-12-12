#!/bin/bash
set -u
cd /downloads/manzil || exit 1
git add -A
git commit -q -m "fix(ui): the splash leaves as soon as any app surface is up, and the owner-portal test waits on the condition

the splash waited only for the login shell, so flows where the login shell never shows (the manager
path) kept the overlay for the full 8s cap. it now dismisses on the login shell, the home tab, the
owner portal or session-locked, with a 3s cap instead of 8s.

the multi-unit owner test waited a blind 60s for #ownerPortal and failed intermittently (same commit
passed on rerun). it now waits on the condition itself, 25s, and on failure throws with the DOM state
that was missing: portal class, display, height, body class, open modals, whether the splash is still
in the document."
TOKEN=$(cat /home/sandbox/.vault/github-manzilsystem-token-26ace1/password)
git push -q "https://x-access-token:$TOKEN@github.com/manzilsystem/Manzil.git" HEAD:refs/heads/perf/splash-hardening
jq -n --arg t "fix(ui): splash leaves on any app surface; owner-portal test waits on the condition" \
      --arg h "perf/splash-hardening" --arg base "main" --arg b "$(cat <<'BODY'
Follow-up to #1580 after the multi-unit owner E2E failed once on 13ae1c2 and passed on rerun of the same commit.

1. The splash now dismisses as soon as any app surface is up (login shell, home tab, owner portal, or session-locked), not just the login shell, and the safety cap drops from 8s to 3s. Before this, the manager path kept the overlay for the full cap.

2. The multi-unit owner test no longer waits a blind 60s: it waits for the condition itself (portal visible AND modal-open gone) with a 25s limit, and on failure throws with the DOM state that was missing (portal class/display/height, body class, open modals, splash still present).

Measured, 390 at 1.6Mbps/150ms/CPUx4, same tree, 3 runs:
- time until the login identifier is visible and hit-testable: 4,459ms before, 4,445ms after (no change). The splash change removes the blank screen; it does not move the moment the user can type.
BODY
)" '{title:$t, head:$h, base:$base, body:$b}' > /tmp/pr6.json
curl -s -X POST -H "Authorization: Bearer $TOKEN" -H "Accept: application/vnd.github+json" \
  https://api.github.com/repos/manzilsystem/Manzil/pulls -d @/tmp/pr6.json | jq -r '.html_url // .message'
