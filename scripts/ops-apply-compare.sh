#!/usr/bin/env bash
# Single-run protocol (NOT wired to any workflow yet): state before -> apply one
# migration with its ledger row in ONE transaction -> state after -> compare.
# Everything stays in a temp dir on the runner; nothing is uploaded; the output
# is names and a result line only (never values, never connection details).
#
# Env: DB_URL (required), VERSION (14 digits), MIGRATIONS_DIR (default supabase/migrations),
#      EXPECTATIONS (default ops/production-expectations.json), PSQL_BIN (default psql; tests use a fake).
# The verified backup step stays in the workflow that calls this script.
set -euo pipefail

: "${DB_URL:?DB_URL is required}"
: "${VERSION:?VERSION is required}"
psql_bin=${PSQL_BIN:-psql}
migrations_dir=${MIGRATIONS_DIR:-supabase/migrations}
expectations=${EXPECTATIONS:-ops/production-expectations.json}
here=$(cd "$(dirname "$0")" && pwd)

[[ "$VERSION" =~ ^[0-9]{14}$ ]] || { echo "النتيجة: فشل (النسخة لازم تكون ١٤ رقم، ما اتنفّذ حاجة)"; exit 1; }
shopt -s nullglob
files=("$migrations_dir/${VERSION}_"*.sql)
[ "${#files[@]}" -eq 1 ] || { echo "النتيجة: فشل (ملف الهجرة مش موجود أو متكرر على main، ما اتنفّذ حاجة)"; exit 1; }
file=${files[0]}

work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

read_state() {
  # stderr is dropped on purpose: psql errors can carry host names or statement text.
  "$psql_bin" "$DB_URL" -X -q -v ON_ERROR_STOP=1 -f "$here/ops-production-state.sql" > "$1" 2>/dev/null && [ -s "$1" ]
}

read_state "$work/before.txt" || { echo "النتيجة: فشل (قراية الحالة قبل التطبيق فشلت، ما اتنفّذ حاجة)"; exit 1; }

if ! "$psql_bin" "$DB_URL" -X -q -v ON_ERROR_STOP=1 --single-transaction -f "$file" \
     -c "insert into supabase_migrations.schema_migrations (version) values ('$VERSION');" >/dev/null 2>&1; then
  echo "النتيجة: فشل (التطبيق فشل في ترانزاكشن واحد، فالهجرة ما اتطبّقتش والمقارنة ما اتنفّذتش)"
  exit 1
fi

read_state "$work/after.txt" || { echo "النتيجة: فشل (الهجرة اتطبّقت بس قراية الحالة بعدها فشلت، المقارنة ما اتنفّذتش. راجع الحالة يدويًا)"; exit 1; }

node -e '
const fs = require("fs");
const [file, version, out] = process.argv.slice(1);
const doc = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : {};
fs.writeFileSync(out, JSON.stringify({
  digest_may_change: (doc[version] || {}).digest_may_change || [],
  not_applied_on_purpose: doc.not_applied_on_purpose || []
}));' "$expectations" "$VERSION" "$work/expectations.json"

set +e
node "$here/check-production-state.cjs" "$work/before.txt" "$work/after.txt" "$work/expectations.json" "$migrations_dir"
rc=$?
set -e
exit "$rc"
