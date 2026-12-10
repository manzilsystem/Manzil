#!/usr/bin/env bash
# مقارنة حالة الإنتاج «قبل/بعد» هجرة: بتفصل الفرق المتوقع عن غير المتوقع.
#
# المشكلة اللي بتحلها: المقارنة الساذجة (diff على كل السطور) بتطلع حمرا على النجاح،
# لأن الهجرة بطبيعتها بتغيّر حاجة (دالة/تريجر/عمود/صف ledger). run أحمر وهو مش أحمر
# بيعوّدنا نتجاهل الأحمر، وبعدها الأحمر الحقيقي بيعدي.
#
# الاستخدام:
#   scripts/ops-compare-state.sh before.txt after.txt object trigger ledger
#   (المعاملات اللي بعد الملفين هي بادئات السطور المتوقعة، مفصولة بمسافات)
#
# السطر في ملفات الحالة شكله:  key|value|value
# المقارنة بتتم على كل السطور ما عدا صفوف ledger (بتتطبع كمتوقعة دايمًا)، وبعدين
# كل سطر اتغيّر بيتصنّف: بادئته في القائمة المتوقعة؟ يبقى متوقع. غير كده يبقى غير متوقع
# والـexit code بيبقى 1.
#
# Exit: 0 = مفيش غير المتوقع · 1 = فيه غير متوقع · 2 = استخدام غلط
set -euo pipefail

if [ "$#" -lt 2 ]; then
    echo "usage: $0 before.txt after.txt [expected-key-prefix ...]" >&2
    exit 2
fi

before="$1"
after="$2"
shift 2
expected_keys="$*"

for file in "$before" "$after"; do
    if [ ! -s "$file" ]; then
        echo "state file is missing or empty: $file" >&2
        exit 2
    fi
done

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

sort "$before" > "$tmp/before.sorted"
sort "$after" > "$tmp/after.sorted"

# سطور اتغيّرت في أي اتجاه، من غير علامات الـdiff نفسها.
diff -u "$tmp/before.sorted" "$tmp/after.sorted" \
    | grep -E '^[+-][^+-]' \
    | sed -e 's/^[+-]//' > "$tmp/changed" || true

: > "$tmp/expected"
: > "$tmp/unexpected"

is_expected() {
    local key="$1"
    local prefix
    for prefix in $expected_keys; do
        case "$key" in
            "$prefix"*) return 0 ;;
        esac
    done
    return 1
}

while IFS= read -r line; do
    [ -n "$line" ] || continue
    key="${line%%|*}"
    if is_expected "$key"; then
        printf '%s\n' "$line" >> "$tmp/expected"
    else
        printf '%s\n' "$line" >> "$tmp/unexpected"
    fi
done < "$tmp/changed"

echo "--- expected differences ($(wc -l < "$tmp/expected" | tr -d ' ') lines) ---"
cat "$tmp/expected"
echo "--- unexpected differences ($(wc -l < "$tmp/unexpected" | tr -d ' ') lines) ---"
cat "$tmp/unexpected"

if [ -s "$tmp/unexpected" ]; then
    echo "FAIL: $(wc -l < "$tmp/unexpected" | tr -d ' ') unexpected difference(s) in production state" >&2
    exit 1
fi

echo "OK: only expected differences"
