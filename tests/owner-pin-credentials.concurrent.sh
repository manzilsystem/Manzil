#!/usr/bin/env bash
# Two-connection races for the owner PIN credential RPCs (audit M5). Each scenario holds
# the first transaction open (row lock) while a second connection runs, so the second
# one is forced to queue behind it. Needs PG* env vars and the migration already applied.
set -euo pipefail
P="psql -v ON_ERROR_STOP=1 -qtAX"
U=10000000-0000-4000-8000-0000000000b1
H=$(printf 'a%.0s' $(seq 64)); H2=$(printf 'b%.0s' $(seq 64)); H3=$(printf 'd%.0s' $(seq 64)); S=$(printf 'c%.0s' $(seq 32))
fail() { echo "FAIL: $*"; exit 1; }
q() { $P -c "$1"; }
setup() {
  q "INSERT INTO auth.users (id) VALUES ('$U') ON CONFLICT DO NOTHING; INSERT INTO public.profiles (id, must_change_pin) VALUES ('$U', false) ON CONFLICT (id) DO UPDATE SET must_change_pin = false; DELETE FROM private.owner_pin_credentials WHERE user_id = '$U';"
  q "SELECT public.owner_pin_credential_create('$U', '$H', '$S', 150000)" >/dev/null
}
state() { q "SELECT (SELECT version FROM private.owner_pin_credentials WHERE user_id='$U') || ',' || (SELECT must_change_pin FROM public.profiles WHERE id='$U')"; }

# 1. reset holds the lock, a change that read the old version queues and must lose
setup
( $P -c "BEGIN; SELECT public.owner_pin_credential_reset('$U', '$H2', '$S', 150000); SELECT pg_sleep(3); COMMIT;" >/dev/null ) &
sleep 1
r=$(q "SELECT coalesce(public.owner_pin_credential_change('$U', '$H3', '$S', 150000, 1)::text, 'null')")
wait
[ "$r" = "null" ] || fail "change that lost to a concurrent reset returned $r"
[ "$(state)" = "2,true" ] || fail "after reset-then-stale-change expected 2,true got $(state)"
echo "ok: reset beats a stale change (gate stays closed)"

# 2. change holds the lock, a reset queues behind it and wins last (version 3, gate closed)
setup
( $P -c "BEGIN; SELECT public.owner_pin_credential_change('$U', '$H2', '$S', 150000, 1); SELECT pg_sleep(3); COMMIT;" >/dev/null ) &
sleep 1
q "SELECT public.owner_pin_credential_reset('$U', '$H3', '$S', 150000)" >/dev/null
wait
[ "$(state)" = "3,true" ] || fail "after change-then-reset expected 3,true got $(state)"
h=$(q "SELECT pin_hash FROM private.owner_pin_credentials WHERE user_id='$U'")
[ "$h" = "$H3" ] || fail "the reset hash must be the stored one"
echo "ok: reset after change keeps the gate closed with the reset hash"

# 3. two changes from the same version: exactly one wins
setup
( $P -c "BEGIN; SELECT public.owner_pin_credential_change('$U', '$H2', '$S', 150000, 1); SELECT pg_sleep(3); COMMIT;" >/dev/null ) &
sleep 1
r=$(q "SELECT coalesce(public.owner_pin_credential_change('$U', '$H3', '$S', 150000, 1)::text, 'null')")
wait
[ "$r" = "null" ] || fail "second change from the same version returned $r"
[ "$(state)" = "2,false" ] || fail "after two racing changes expected 2,false got $(state)"
echo "ok: only one of two changes from the same version wins"

# 4. two creates: exactly one inserts
q "DELETE FROM private.owner_pin_credentials WHERE user_id = '$U'"
( $P -c "BEGIN; SELECT public.owner_pin_credential_create('$U', '$H2', '$S', 150000); SELECT pg_sleep(3); COMMIT;" >/dev/null ) &
sleep 1
r=$(q "SELECT coalesce(public.owner_pin_credential_create('$U', '$H3', '$S', 150000)::text, 'null')")
wait
[ "$r" = "null" ] || fail "second create returned $r"
echo "ok: only one concurrent create inserts"

q "DELETE FROM private.owner_pin_credentials WHERE user_id = '$U'; DELETE FROM public.profiles WHERE id = '$U'; DELETE FROM auth.users WHERE id = '$U';"
echo "owner PIN credential concurrency tests passed"
