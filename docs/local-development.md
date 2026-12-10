# Local development and test data

## Scope

The Supabase seed is **local-only**. It creates fictional users, four apartments, sample subscriptions, collections, expenses, notices, notifications, and movements across the three cashboxes. It never imports data from hosted Manzil.

Disposable local credentials:

| Role | Login | Password / PIN |
|---|---|---|
| Manager | `manager@manzil.invalid` | `Manzil-Local-Only-2026!` |
| Owner 101 | `+201555001101` | `123456` |
| Owner 102 | `+201555001102` | `654321` |

These credentials and `.invalid` addresses are test-only. Never reuse them in a hosted environment.

## Editing the page shell

`index.html` is generated from `src/index.template.html` and the partials in `src/partials/`. Edit those sources, then rebuild:

```sh
npm run build:index
```

The generated files (`index.html`, `sw.js`, `version.json`, `js/telemetry.js`,
`css/tailwind.css`, `vendor/`) are not committed: git ignores them and both CI and the
deploy workflow build them. Never edit them by hand and never commit them; a stale copy
on your disk is replaced by `npm run build:index`.

## Run the local database

Requirements: Docker-compatible runtime, Supabase CLI, and Node.js 22+.

From the repository root:

```sh
supabase start
supabase db reset --local
node --test tests/local-seed.test.cjs
```

`supabase db reset --local` rebuilds the local database from tracked migrations, then loads `supabase/seed.sql`. The seed fails if fixture counts or cashbox/monthly-close calculations drift.

Run the integration verification against the local database:

```sh
DB_URL="$(supabase status -o env | sed -n 's/^DB_URL=//p' | tr -d '"')"
psql "$DB_URL" -v ON_ERROR_STOP=1 -f tests/local-seed.verify.sql
```

Expected 2026-11 closing balances:

| Account | Closing balance |
|---|---:|
| Main | 1,120 EGP |
| Development | 150 EGP |
| Emergency | 175 EGP |
| **Total** | **1,445 EGP** |

The SQL integration check also verifies owner RLS: each owner sees only their own apartment, payments, and notifications, and cannot read internal notes or subscription-rate history.

Stop the stack with `supabase stop`. Use `supabase stop --no-backup` only when intending to discard local Docker volumes.

## Browser tests

The Playwright suite serves the static app on `http://127.0.0.1:8123` and covers the shell, the service worker handshake, the Content Security Policy, local error capture, and all eight settings sections on desktop and mobile viewports.

```sh
npm ci
npm run e2e:install
npm run e2e
```

Run a single file with `npx playwright test e2e/settings.spec.js --project=mobile`. Failure traces are written to `test-results/`, which is not committed.


## Production safety

- Never run `supabase db reset --linked`, `supabase db reset --remote`, or a reset with a hosted `--db-url`.
- Do not run `supabase link` as part of this local seed workflow.
- Never copy production users, phone numbers, access tokens, or financial records into seed files.
- Keep hosted backup and restore workflows separate from local fixtures.

**Frontend limitation:** `js/supabase.js` currently contains the hosted project URL. Until a separate local-frontend configuration change is merged, do not use the browser app with these local credentials; this setup validates the local database through CLI and SQL only.

## قاعدة: مفيش object في الإنتاج بره الهجرات

أي عمود أو جدول أو دالة أو جدولة موجودة على الإنتاج لازم تكون في `supabase/migrations/`.
الاستثناء الوحيد هو **بيانات** لصفوف موجودة (زي تعبئة عمود قديم)، ومكانها `supabase/manual/`
ومكتوبة في `supabase/manual/README.md` مع سبب بقائها هناك.

السبب إن الحاجة دي وقعت فعلًا: `buildings.arrears_reminders_enabled` و`arrears_reminder_day`
كانوا على الإنتاج ومش في أي هجرة، والتطبيق بيقراهم في كل تحميل، فأي بيئة مبنية من الهجرات
كانت ناقصاهم. الحارس هو `local-seed`: بيبني السكيمة من الهجرات وبيشغّل التطبيق عليها،
فالعمود الناقص بيظهر كـ4xx في اللوج قبل ما يوصل الإنتاج.

