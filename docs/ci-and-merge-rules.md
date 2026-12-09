# CI checks and merge rules

Branch protection on `main` (ruleset "Protect main"): no deletion, no force push, pull request required (0 approvals), and required status checks that must be green on the pull request's own head commit. `strict_required_status_checks_policy` is off, so a branch that is behind `main` can still merge once its six checks pass.

There is **no bypass actor** on the ruleset: nobody, including automation, can merge past the six required checks.

Required checks:

- `Node regression tests`
- `Migration drift`
- `Chromium smoke and settings flows (1)` to `(4)`

Browser E2E (`.github/workflows/e2e.yml`) runs four Chromium shards on every pull request, with no path filter, so each shard context always reports a status. All four are required, including on pull requests that change only docs, migrations or edge functions.

## Notes

- Merging a pull request that adds a migration applies it to production automatically. Edge functions need a separate deploy after the merge.
- Runners are `ubuntu-latest` on a public repository.
- `index.html`, `sw.js` and `js/telemetry.js` are generated. Run `npm run build:index` after JS changes and rebases.

## Deployment (GitHub Pages)

`main` is published by `.github/workflows/deploy-pages.yml`, and only after the six required checks above are green on the same commit. The `gate` job polls that commit's check-runs and fails if any required check fails or has not reported within 40 minutes; the `deploy` job then uploads the repository root as the Pages artifact and deploys it.

Before this workflow existed, Pages used the legacy branch builder (`build_type: legacy`, source `main`, path `/`), which published every push to `main` regardless of CI status. That is why the site could go live with red checks.

### Rollback

If publishing stops working, put Pages back on the legacy builder:

```bash
gh api -X PUT repos/manzilsystem/Manzil/pages \
  -f build_type=legacy \
  -f 'build_source[branch]=main' \
  -f 'build_source[path]=/'
```

The site then serves `main` directly again, as it did before, without waiting for CI. Disable the workflow in the same step so two publishers never run at once.

### What is published

Only the app surface is published: `index.html`, any other root page, `sw.js`, `manifest.json`, `version.json`, `favicon.ico`, and the `css/`, `js/`, `vendor/`, `icons/` and `fonts/` directories, plus the few internal files the app references by path in code (`docs/receipt-type-lock.md`, `tests/receipt-type-lock.test.cjs`, `tests/report-basis-guard.test.cjs`, `scripts/places/build_foursquare_places.py`, `src/partials/space-bar.html`). `tests/`, `e2e/`, `supabase/`, `scripts/`, `src/` and `docs/` are not published. The legacy builder used to publish the whole repository.
