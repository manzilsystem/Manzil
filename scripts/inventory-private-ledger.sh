#!/usr/bin/env bash
# Private path only (never run by CI, output never committed): read the migration
# ledger from the "production-state-after-<sha>" artifact that the main-branch
# workflow "Production state after merge" already produced. No database
# connection. Verifies the source before use: the run is a push on main, it
# succeeded, and its head sha is the current main sha. Prints the snapshot time.
# Usage: GH_TOKEN=... scripts/inventory-private-ledger.sh /tmp/ledger.txt
set -euo pipefail
out=${1:?usage: inventory-private-ledger.sh OUT_FILE}
repo=${REPO:-manzilsystem/Manzil}
sha=$(gh api "/repos/$repo/commits/main" --jq .sha)
case "$sha" in *[!0-9a-f]*|"") echo "bad main sha" >&2; exit 1 ;; esac
meta=$(gh api "/repos/$repo/actions/artifacts?name=production-state-after-$sha&per_page=1" \
  --jq '.artifacts[0] | select(. != null and .expired == false) | "\(.workflow_run.id) \(.created_at)"')
[ -n "$meta" ] || { echo "no snapshot yet for main $sha" >&2; exit 2; }
run_id=${meta%% *}
case "$run_id" in *[!0-9]*|"") echo "bad run id" >&2; exit 1 ;; esac
gh api "/repos/$repo/actions/runs/$run_id" --jq '[.event, .head_branch, .head_sha, .conclusion] | @tsv' \
  | grep -qx "$(printf 'push\tmain\t%s\tsuccess' "$sha")" || { echo "snapshot run is not a successful push on main for $sha" >&2; exit 3; }
tmp=$(mktemp -d)
gh run download "$run_id" --repo "$repo" --name "production-state-after-$sha" --dir "$tmp" >/dev/null
grep '^ledger|' "$tmp/after.txt" | cut -d'|' -f2 > "$out"
rm -rf "$tmp"
echo "snapshot_sha=${sha:0:8} as_of=${meta#* } versions=$(wc -l < "$out")"
