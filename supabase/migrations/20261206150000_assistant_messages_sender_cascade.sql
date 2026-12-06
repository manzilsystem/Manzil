-- Deleting a user failed with a check violation: assistant_messages.sender_id was
-- declared ON DELETE SET NULL while assistant_messages_sender_consistency requires a
-- 'user' message to keep a sender. Any owner or manager who had ever talked to عم عبده
-- therefore could not be deleted at all (HTTP 500 from the Auth admin endpoint), and a
-- manager had to hand-delete the conversation first.
--
-- Those messages belong to the person they came from, so the delete cascades with the
-- account instead of leaving orphan rows behind.

alter table public.assistant_messages
  drop constraint assistant_messages_sender_id_fkey;

alter table public.assistant_messages
  add constraint assistant_messages_sender_id_fkey
  foreign key (sender_id) references auth.users(id) on delete cascade;
