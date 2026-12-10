# Push notifications (app closed)

Status: code is in the repo, nothing is applied to the hosted project. The app shows no
"تفعيل الإشعارات" button until `PUSH_VAPID_PUBLIC_KEY` in `js/push.js` is filled in.

## Parts
- `js/push.js`, `js/push-sw.js`: permission, subscription, service worker `push` and `notificationclick`.
- `supabase/migrations/20261126003000_push_subscriptions.sql`: table + RLS (own rows only). Apply by hand.
- `supabase/functions/send-push`: sends the Web Push (VAPID + aes128gcm, WebCrypto only, no npm). Deploy by hand:
  `npx supabase functions deploy send-push --project-ref musvcrkljccubwbcrtjs --no-verify-jwt`
  (it checks the `x-push-secret` header itself; it is not in `config.toml` because Branching deploys are capped).

## Rollout order (needs the owner's go-ahead, none of this is done yet)
1. Create a VAPID key pair on a trusted machine, not in chat:
   `npx web-push generate-vapid-keys --json`. Keep the private key out of git, logs and messages.
2. Set Edge Function secrets (dashboard or CLI): `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
   `VAPID_SUBJECT` (`mailto:` address), `PUSH_WEBHOOK_SECRET` (long random string).
3. Apply the migration.
4. Deploy `send-push`.
5. Dashboard > Database > Webhooks: new webhook on table `public.notifications`, event INSERT,
   type HTTP request, POST to `https://musvcrkljccubwbcrtjs.supabase.co/functions/v1/send-push`,
   header `x-push-secret: <PUSH_WEBHOOK_SECRET>`.
6. Put the PUBLIC key into `PUSH_VAPID_PUBLIC_KEY` in `js/push.js`, rebuild (`node scripts/build-index.mjs`), release.
7. Test on a real phone: enable the button, close the app, record an expense. iPhone needs iOS 16.4+ with the app added to the home screen.

## Behaviour
- Manager notifications (no target user) go to every manager of the building; owner notifications go to that owner.
- The same notification never shows twice: the payload id is the notification `tag`, and the service worker skips showing it when the app is open and visible.
- Sign-out removes this device's row; signing in again re-registers silently if permission is still granted.
- Dead endpoints (404/410) are deleted by the function.


## Trigger (replaces the dashboard webhook)

Migration `20261126053000_notifications_push_trigger.sql` adds `private.notify_push()` and an AFTER INSERT trigger on `public.notifications`. It posts to send-push through pg_net with `x-push-secret` read from `vault` (secret name `push_webhook_secret`, same value as the function secret `PUSH_WEBHOOK_SECRET`). Missing secret or any error: it does nothing and the insert succeeds. To rotate, update both the function secret and the vault entry. Rollback: `drop trigger notifications_notify_push on public.notifications; drop function private.notify_push();`.

## Delivery observability (L10)

Migration `20261201050000_push_deliveries.sql` adds `public.push_deliveries`: one row per notification the send-push function handled, written by the function with the service role. Statuses: `delivered` (every endpoint accepted), `partial` (some accepted), `no_devices` (no push subscriptions), `no_recipients` (no target users), `failed` (devices existed, none accepted), `error` (a lookup failed; the `error` column says which). A logging failure never changes the push response. Managers read their own building's rows (`push_deliveries_select_managers` policy); there are no client INSERT/UPDATE/DELETE grants. To inspect from the dashboard SQL editor:

```sql
select status, sent_count, removed_count, error, created_at
from public.push_deliveries
order by created_at desc
limit 50;
```

Note: rows appear only for function versions that include the logging code; deploy `send-push` after merging the migration.

## Notification actions (the bell and the push open the same place)

Every notification carries `action_path`, and both entry points route it through one function:
`routeNotificationAction(actionPath, { role })` in `js/access.js`. The bell
(`openManagerNotification`) and the service-worker message handler in `js/push.js` call it, so a
path can never open something in the app and do nothing from a push. There is no per-entry-point
map any more.

| `action_path` | Manager | Owner |
| --- | --- | --- |
| `#expense-<id>` | transaction detail sheet for that expense (`openTransactionDetail('expense', id)`) | — |
| `#income-<id>` | transaction detail sheet for that receipt | — |
| `#tab-<name>` | that tab (`dashboard`, `income`, `expenses`, `cashbox`, `residents`, `reports`) | — |
| `#settings-backup`, `#settings-notifications` | settings modal on that section | — |
| `#arrears-reminders` | arrears reminders list | — |
| `/?tab=reports&report=<id>` | reports tab with that report open | — |
| `#owner-receipts`, `#owner-reports` | — | that section of the owner portal |
| anything else | the notification list itself | the notification list itself |

An unknown or unusable path never does nothing: the router returns `false` and the caller opens the
notification itself. A path that points at a row that is no longer in local state (a deleted
expense) also falls through to the notification list.

`public.notifications.kind` is a CHECK constraint and it now lists only kinds that a producer
actually writes: `payment`, `expense`, `collection_due`, `backup_stale`, `announcement`,
`review_needed`. `unpaid` and `partial` were removed by
`20261210100000_drop_dead_notification_kinds.sql`: no producer ever wrote them (arrears and partial
payments reach the manager through `collection_due` plus the reminder job), and production held zero
rows of either kind. A new kind needs a migration, a producer, and an `action_path` the router
handles.

`collection_due` has two producers. `private.queue_arrears_reminder_nudges` writes the after-due
nudge (one per month, from the reminder day, never before the due day plus grace days).
`public.notify_subscription_due_if_needed` writes the before-due reminder: three days ahead of
`subscription_due_day`, one notification per building per month, only when at least one apartment
still owes this month, and it opens the unpaid apartments list (`#arrears-reminders`). Suspended
apartments and apartments whose billing has not started are not counted. Both keys live in the same
kind, and their dedupe keys are different (`arrears-nudge:YYYY-MM` and `subscription-due:YYYY-MM`),
so a paid month produces neither.

`announcement` is reserved for now: its only producer was `public.notify_client_error_spike` (the
client-error monitor), and that producer is stopped because the notification opened the settings
screen, not the thing itself, and the app has no error log screen to open instead. The function keeps
its exact signature but is a no-op (returns `0`, inserts nothing) after
`20261210101000_drop_client_error_spike_notification.sql`, so the daily monitor finishes with a 200
instead of a 500 and no manager gets a notification. The kind stays in the constraint and the old rows
stay; client-error logging and the `client_errors` table are untouched. When an in-app error log
exists, the notification comes back pointed at it.
