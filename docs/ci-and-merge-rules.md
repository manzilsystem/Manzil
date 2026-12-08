# CI checks and merge rules

Branch protection on `main` (ruleset "Protect main"): no deletion, no force push, pull request required (0 approvals), and strict required status checks (a branch must be up to date with `main` before it merges).

Required checks:

- `Node regression tests`
- `Migration drift`
- `Chromium smoke and settings flows (1)` to `(4)`

Browser E2E (`.github/workflows/e2e.yml`) runs four Chromium shards on every pull request, with no path filter, so each shard context always reports a status. All four are required, including on pull requests that change only docs, migrations or edge functions.

## Notes

- Merging a pull request that adds a migration applies it to production automatically. Edge functions need a separate deploy after the merge.
- Runners are `ubuntu-latest` on a public repository.
- `index.html`, `sw.js` and `js/telemetry.js` are generated. Run `npm run build:index` after JS changes and rebases.
