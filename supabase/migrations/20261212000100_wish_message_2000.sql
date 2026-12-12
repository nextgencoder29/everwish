-- Wishes can be up to 2000 characters (was 1000).
-- 1. The stored message's check constraint.
-- 2. submit_wish's own validation: its current definition is rewritten in place
--    (CREATE OR REPLACE keeps its owner, grants and settings).

alter table public.wish_contents drop constraint if exists wish_contents_message_check;
alter table public.wish_contents
  add constraint wish_contents_message_check check (char_length(trim(message)) between 1 and 2000);

do $$
declare
  v_def text := pg_get_functiondef(
    'public.submit_wish(uuid, text, text, text, text, public.wish_identity_mode, text, text[], boolean, jsonb, uuid, text)'::regprocedure);
begin
  if position('char_length(v_message) not between 1 and 1000' in v_def) = 0 then
    raise exception 'submit_wish no longer has the 1000-character check; update this migration';
  end if;
  execute replace(v_def, 'char_length(v_message) not between 1 and 1000', 'char_length(v_message) not between 1 and 2000');
end
$$;
