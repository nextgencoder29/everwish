-- =============================================================================
-- Top fans, notifications, administration (pgTAP)
-- =============================================================================
begin;
create extension if not exists pgtap with schema extensions;
select no_plan();

create function pg_temp.set_clock(p_at timestamptz) returns void language sql security definer
  as $$ update public.app_clock set "offset" = p_at - now() $$;
create function pg_temp.act_as(p_uid uuid) returns void language plpgsql as $$
begin
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
end $$;
create function pg_temp.visitor() returns void language plpgsql as $$
begin
  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
end $$;
create function pg_temp.server() returns void language plpgsql as $$
begin
  perform set_config('role', 'service_role', true);
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;
create function pg_temp.me() returns void language plpgsql as $$
begin
  perform set_config('role', 'postgres', true);
  perform set_config('request.jwt.claims', '', true);
end $$;
create function pg_temp.tid(p_slug text) returns uuid language sql security definer
  as $$ select id from public.trees where slug = p_slug $$;
create function pg_temp.wid(p_msg text) returns uuid language sql security definer
  as $$ select c.wish_id from public.wish_contents c join public.wishes w on w.id = c.wish_id join public.trees t on t.id = w.tree_id
        where c.message = p_msg and t.slug like 'fanTree%' $$;
create function pg_temp.wstatus(p_msg text) returns text language sql security definer
  as $$ select w.status::text from public.wishes w join public.wish_contents c on c.wish_id = w.id join public.trees t on t.id = w.tree_id
        where c.message = p_msg and t.slug like 'fanTree%' $$;
create function pg_temp.wish(p_author uuid, p_msg text, p_mode public.wish_identity_mode default 'signed', p_name text default null, p_slug text default 'fanTreeA')
returns uuid language sql security definer as $$
  select wish_id from public.submit_wish(p_author, p_slug, p_msg, 'bauble-red', 'holly', p_mode,
                                         case when p_mode = 'signed' then coalesce(p_name, 'Someone') end)
$$;

-- Leftovers from other local runs (e2e, integration) would leak into shared queues: set them aside (rolled back).
update public.notification_emails set status = 'skipped' where status in ('pending', 'sending');
update public.content_reports set status = 'dismissed' where status in ('open', 'reviewing');
delete from public.admin_actions;
delete from public.abuse_events;
update public.profiles set role = 'user' where role <> 'user';

-- Owner Olga; fans Leo, Mia, Nia, Ray (prefers to stay off leaderboards), Sam (secret), Zed (spammer).
-- Staff: Ada (admin), Max (moderator). Gus is a guest.
insert into auth.users (id, email, is_anonymous, aud, role) values
  ('80000000-0000-0000-0000-00000000000a', 'olga@fans.dev', false, 'authenticated', 'authenticated'),
  ('80000000-0000-0000-0000-00000000000b', 'leo@fans.dev',  false, 'authenticated', 'authenticated'),
  ('80000000-0000-0000-0000-00000000000c', 'mia@fans.dev',  false, 'authenticated', 'authenticated'),
  ('80000000-0000-0000-0000-00000000000d', 'nia@fans.dev',  false, 'authenticated', 'authenticated'),
  ('80000000-0000-0000-0000-00000000000e', 'ray@fans.dev',  false, 'authenticated', 'authenticated'),
  ('80000000-0000-0000-0000-00000000000f', 'sam@fans.dev',  false, 'authenticated', 'authenticated'),
  ('80000000-0000-0000-0000-000000000010', 'zed@fans.dev',  false, 'authenticated', 'authenticated'),
  ('80000000-0000-0000-0000-0000000000ad', 'ada@fans.dev',  false, 'authenticated', 'authenticated'),
  ('80000000-0000-0000-0000-0000000000ac', 'max@fans.dev',  false, 'authenticated', 'authenticated'),
  ('80000000-0000-0000-0000-000000000099', null,            true,  'authenticated', 'authenticated');
update public.profiles set role = 'admin' where id = '80000000-0000-0000-0000-0000000000ad';
update public.profiles set role = 'moderator' where id = '80000000-0000-0000-0000-0000000000ac';
update public.profiles set show_on_leaderboards = false where id = '80000000-0000-0000-0000-00000000000e';
insert into public.trees (owner_id, slug, template_id, title, owner_name) values
  ('80000000-0000-0000-0000-00000000000a', 'fanTreeA', 'classic-pine', 'Olga''s tree', 'Olga'),
  ('80000000-0000-0000-0000-00000000000a', 'fanTreeB', 'classic-pine', 'Olga''s other tree', 'Olga');

-- Written in March: opens this Christmas.
select pg_temp.set_clock('2026-03-01 12:00+00');
select pg_temp.wish('80000000-0000-0000-0000-00000000000b', 'Leo one', 'signed', 'Leo');
select pg_temp.wish('80000000-0000-0000-0000-00000000000b', 'Leo two', 'signed', 'Leo L.');
select pg_temp.wish('80000000-0000-0000-0000-00000000000c', 'Mia one', 'signed', 'Mia');
select pg_temp.wish('80000000-0000-0000-0000-00000000000c', 'Mia two', 'signed', 'Mia');
select pg_temp.wish('80000000-0000-0000-0000-00000000000d', 'Nia one', 'signed', 'Nia');
select pg_temp.wish('80000000-0000-0000-0000-00000000000e', 'Ray one', 'signed', 'Ray');
select pg_temp.wish('80000000-0000-0000-0000-00000000000f', 'Sam secret', 'secret');
select pg_temp.wish('80000000-0000-0000-0000-00000000000f', 'Sam guess', 'guess');

-- =============================== TOP FANS ===================================
select pg_temp.visitor();
select is((select count(*)::int from public.get_leaderboard('fanTreeA')), 0, 'before Christmas nobody is on the leaderboard (names are sealed)');

select pg_temp.set_clock('2026-12-25 10:00+00');
select pg_temp.visitor();
select results_eq(
  $$ select rank, display_name, wish_count, contributors, is_anonymous from public.get_leaderboard('fanTreeA') $$,
  $$ values (1, 'Leo L.', 2, 1, false), (1, 'Mia', 2, 1, false), (3, 'Nia', 1, 1, false), (null::int, null::text, 3, 2, true) $$,
  'ties share a rank; latest signed name; anonymous contributors (secret, guess and Ray who opted out) in one row');
select ok(not exists (select 1 from public.get_leaderboard('fanTreeA') where display_name = 'Ray'), 'opted-out writers are not named');
select results_eq($$ select rank, display_name, wish_count from public.get_top_fans('fanTreeA') $$,
                  $$ values (1, 'Leo L.', 2), (1, 'Mia', 2), (3, 'Nia', 1) $$, 'get_top_fans: the named rows');
select is((select count(*)::int from public.get_leaderboard('fanTreeA', 1) where not is_anonymous), 1, 'the limit applies to named rows');

select pg_temp.act_as('80000000-0000-0000-0000-00000000000c');
select is((select display_name from public.get_leaderboard('fanTreeA') where is_me), 'Mia', 'a fan sees which row is theirs');

-- A hidden wish no longer counts
select pg_temp.act_as('80000000-0000-0000-0000-00000000000a');
select public.set_wish_status(pg_temp.wid('Leo two'), 'hidden');
select pg_temp.visitor();
select results_eq($$ select rank, display_name, wish_count from public.get_top_fans('fanTreeA') $$,
                  $$ values (1, 'Mia', 2), (2, 'Leo', 1), (2, 'Nia', 1) $$, 'only valid (visible) wishes count');

-- Visibility settings
select pg_temp.act_as('80000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.set_tree_leaderboard('fanTreeA', 'owner', false) $$, 'P0001', 'TREE_NOT_FOUND', 'only the owner changes the leaderboard');
select pg_temp.act_as('80000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.set_tree_leaderboard('fanTreeA', 'owner', false) $$, 'owner: leaderboard just for me, no anonymous row');
select is((select count(*)::int from public.get_leaderboard('fanTreeA') where is_anonymous), 0, 'anonymous row hidden by the owner');
select is((select count(*)::int from public.get_leaderboard('fanTreeA')), 3, 'the owner still sees the named rows');
select results_eq($$ select leaderboard_visibility::text, leaderboard_show_anonymous from public.get_public_tree('fanTreeA') $$,
                  $$ values ('owner', false) $$, 'the tree page knows the settings');
select pg_temp.visitor();
select is((select count(*)::int from public.get_leaderboard('fanTreeA')), 0, '"owner only": visitors see nothing');
select pg_temp.act_as('80000000-0000-0000-0000-00000000000a');
select public.set_tree_leaderboard('fanTreeA', 'hidden', true);
select is((select count(*)::int from public.get_leaderboard('fanTreeA')), 0, '"hidden": nobody, the owner included');
select public.set_tree_leaderboard('fanTreeA', 'public', true);

-- People control their own name
select pg_temp.act_as('80000000-0000-0000-0000-00000000000d');
update public.profiles set show_on_leaderboards = false where id = '80000000-0000-0000-0000-00000000000d';
select pg_temp.visitor();
select is((select wish_count from public.get_leaderboard('fanTreeA') where is_anonymous), 4, 'Nia opted out: counted with the anonymous contributors');
select pg_temp.act_as('80000000-0000-0000-0000-00000000000d');
update public.profiles set show_on_leaderboards = true where id = '80000000-0000-0000-0000-00000000000d';
select throws_ok($$ update public.profiles set role = 'admin' where id = '80000000-0000-0000-0000-00000000000d' $$,
                 '42501', null, 'but nobody can make themselves staff');

-- ============================= NOTIFICATIONS ================================
select pg_temp.set_clock('2026-12-01 12:00+00');
select pg_temp.act_as('80000000-0000-0000-0000-00000000000a');
select is(public.get_unread_notification_count(), 8, 'a new-wish alert for every wish (one was hidden, its alert stays)');
select is((select count(*)::int from public.get_my_notifications() where type = 'new_wish' and tree_slug = 'fanTreeA'), 8, 'listed with the tree');
select ok((select bool_and(not (payload ? 'display_name')) from public.get_my_notifications(false, 100)), 'alerts never name the sender');
select is(public.mark_notifications_read((select array_agg(id) from (select id from public.get_my_notifications(false, 3)) x)), 3, 'mark some read');
select is(public.get_unread_notification_count(), 5, 'unread count drops');
select is((select count(*)::int from public.get_my_notifications(true, 100)), 5, 'unread filter');
select lives_ok($$ select public.mark_notification_unread((select id from public.get_my_notifications(false, 1))) $$, 'mark one unread again');
select is(public.get_unread_notification_count(), 6, 'unread again');
select is(public.mark_notifications_read(), 6, 'mark all read');
select is(public.get_unread_notification_count(), 0, 'all read');

select pg_temp.act_as('80000000-0000-0000-0000-00000000000b');
select is((select count(*)::int from public.get_my_notifications(false, 100)), 0, 'nobody else sees Olga''s notifications');
select is(public.mark_notifications_read((select array_agg(id) from public.notifications)), 0, 'or marks them');
select is((select count(*)::int from public.notifications), 0, 'or reads the table');

-- With no saved settings, new-wish emails go out right away
select pg_temp.me();
select ok((select count(*) from public.notification_emails
            where user_id = '80000000-0000-0000-0000-00000000000a' and type = 'new_wish' and frequency = 'instant' and status = 'pending') > 0,
          'by default a new wish queues an email right away');
delete from public.notification_emails where user_id = '80000000-0000-0000-0000-00000000000a';

-- Preferences
select pg_temp.act_as('80000000-0000-0000-0000-00000000000a');
select results_eq($$ select new_wish_in_app, new_wish_email::text, christmas_in_app, christmas_email, report_updates_in_app, has_email
                       from public.get_notification_preferences() $$,
                  $$ values (true, 'instant', true, false, true, true) $$, 'defaults: in-app on, new-wish email right away');
select lives_ok($$ select public.set_notification_preferences(false, 'instant', true, true, true) $$, 'in-app off, email on');
select pg_temp.wish('80000000-0000-0000-0000-00000000000b', 'Leo three', 'signed', 'Leo');
select pg_temp.act_as('80000000-0000-0000-0000-00000000000a');
select is(public.get_unread_notification_count(), 0, 'no in-app alert when turned off');
select pg_temp.me();
select results_eq($$ select type::text, frequency::text, status from public.notification_emails where user_id = '80000000-0000-0000-0000-00000000000a' $$,
                  $$ values ('new_wish', 'instant', 'pending') $$, 'an email is queued instead');
select pg_temp.act_as('80000000-0000-0000-0000-00000000000a');
select throws_ok($$ select count(*) from public.notification_emails $$, '42501', null, 'the email queue is not readable by users');
select public.set_notification_preferences(true, 'daily', true, true, true);
select pg_temp.me();
select is((select status from public.notification_emails where user_id = '80000000-0000-0000-0000-00000000000a'), 'skipped',
          'changing the email setting drops emails not sent yet');

select pg_temp.act_as('80000000-0000-0000-0000-000000000099');
select throws_ok($$ select public.set_notification_preferences(true, 'instant', true, true, true) $$, 'P0001', 'REGISTERED_ACCOUNT_REQUIRED',
                 'guests have no email preferences');
select pg_temp.visitor();
select throws_ok($$ select public.get_unread_notification_count() $$, '42501', null, 'visitors have no notifications');

-- The email job (server only)
select pg_temp.wish('80000000-0000-0000-0000-00000000000c', 'Mia three', 'signed', 'Mia');
select pg_temp.act_as('80000000-0000-0000-0000-00000000000a');
select throws_ok($$ select * from public.claim_notification_emails('daily') $$, '42501', null, 'users cannot run the email job');
select pg_temp.server();
select is((select count(*)::int from public.claim_notification_emails('instant')), 0, 'nothing instant due');
create temp table claimed as select * from public.claim_notification_emails('daily');
select results_eq($$ select email, type::text, tree_slug from claimed $$, $$ values ('olga@fans.dev', 'new_wish', 'fanTreeA') $$,
                  'the daily batch: address, kind and tree (never the sender or message)');
select ok(not exists (select 1 from claimed where payload::text ilike '%Mia%'), 'no sender in the email data');
select is((select count(*)::int from public.claim_notification_emails('daily')), 0, 'claimed emails are not handed out twice');
select public.complete_notification_emails((select array_agg(id) from claimed), true);
select pg_temp.me();
select is((select status from public.notification_emails where id = (select id from claimed)), 'sent', 'marked sent');

-- Christmas alert, once per tree per year
select pg_temp.server();
select is(public.queue_christmas_notifications(), 0, 'not Christmas yet: nothing');
select pg_temp.set_clock('2026-12-25 07:00+00');
select ok(public.queue_christmas_notifications() >= 1, 'Christmas morning: alerts go out');
select is(public.queue_christmas_notifications(), 0, 'running the job again sends nothing twice');
select pg_temp.me();
select is((select count(*)::int from public.notifications where type = 'tree_revealed' and user_id = '80000000-0000-0000-0000-00000000000a'), 1,
          'one alert for Olga: only the tree whose wishes opened');
select results_eq($$ select payload ->> 'year', (payload ->> 'count')::int from public.notifications
                     where type = 'tree_revealed' and user_id = '80000000-0000-0000-0000-00000000000a' $$,
                  $$ values ('2026', 9) $$, 'with the year and how many opened (the hidden wish is not counted)');

-- ============================ ADMINISTRATION ================================
-- Everyone else is turned away by the database itself.
select pg_temp.act_as('80000000-0000-0000-0000-00000000000b');
select throws_ok($$ select * from public.admin_overview() $$, 'P0001', 'FORBIDDEN', 'users cannot read the dashboard');
select throws_ok($$ select * from public.admin_list_wishes() $$, 'P0001', 'FORBIDDEN', 'or moderate');
select throws_ok($$ select public.admin_set_user_role('80000000-0000-0000-0000-00000000000b', 'admin') $$, 'P0001', 'FORBIDDEN',
                 'or promote themselves');
select is(public.staff_role(), null, 'and have no staff role');
select pg_temp.visitor();
select throws_ok($$ select * from public.admin_overview() $$, '42501', null, 'visitors cannot even call admin functions');
select ok(not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                       where n.nspname = 'public' and p.proname like 'admin\_%' and has_function_privilege('anon', p.oid, 'execute')),
          'no admin function is executable by anon');

-- Moderators: dashboard, wishes, reports, spam; not users or trees
select pg_temp.act_as('80000000-0000-0000-0000-0000000000ac');
select is(public.staff_role(), 'moderator'::public.user_role, 'Max is a moderator');
select results_eq($$ select users_total >= 10, trees_total >= 2, wishes_total >= 10 from public.admin_overview() $$,
                  $$ values (true, true, true) $$, 'overview: users, trees, wishes');
select is((select count(*)::int from public.admin_daily_activity(7)), 7, 'activity per day');
select throws_ok($$ select * from public.admin_list_users() $$, 'P0001', 'FORBIDDEN', 'moderators do not manage users');
select throws_ok($$ select * from public.admin_list_trees() $$, 'P0001', 'FORBIDDEN', 'or trees');
select is((select count(message)::int from public.admin_list_wishes('all', 'fanTreeA')), 0, 'unreported messages stay private, even to staff');

-- A report comes in
select pg_temp.act_as('80000000-0000-0000-0000-00000000000a');
select lives_ok($$ select public.report_wish(pg_temp.wid('Nia one'), 'harassment', 'Not nice') $$,
                'the owner reports a wish');
select throws_ok($$ select public.report_wish(pg_temp.wid('Nia one'), 'spam') $$,
                 'P0001', 'ALREADY_REPORTED', 'once');
select pg_temp.act_as('80000000-0000-0000-0000-00000000000d');
select throws_ok($$ select public.report_wish(pg_temp.wid('Nia one'), 'spam') $$,
                 'P0001', 'OWN_WISH', 'nobody reports their own wish');

select pg_temp.act_as('80000000-0000-0000-0000-0000000000ac');
select results_eq($$ select reason::text, details, wish_message, tree_slug from public.admin_list_reports('open') $$,
                  $$ values ('harassment', 'Not nice', 'Nia one', 'fanTreeA') $$, 'moderators see open reports with the wish');
select is((select message from public.admin_list_wishes('reported', 'fanTreeA')), 'Nia one', 'a reported wish can be read for moderation');
select is((select author_id from public.admin_list_wishes('reported', 'fanTreeA')), null, 'its author stays hidden from moderators');
select lives_ok($$ select public.admin_resolve_report((select id from public.admin_list_reports('open')), 'remove', 'harassment') $$,
                'remove it');
select is(pg_temp.wstatus('Nia one'), 'removed', 'the wish is removed');
select is((select count(*)::int from public.admin_list_reports('open')), 0, 'the report is closed');
select pg_temp.act_as('80000000-0000-0000-0000-00000000000a');
select results_eq($$ select payload ->> 'outcome', payload ->> 'status' from public.get_my_notifications() where type = 'report_update' $$,
                  $$ values ('removed', 'actioned') $$, 'the reporter hears how it ended');

-- Content removal by status, with an audit trail
select pg_temp.act_as('80000000-0000-0000-0000-0000000000ac');
select lives_ok($$ select public.admin_set_wish_status(pg_temp.wid('Mia one'), 'hidden', 'testing') $$,
                'moderators hide any wish');
select pg_temp.act_as('80000000-0000-0000-0000-0000000000ad');
select is((select array_agg(action order by created_at) from public.admin_actions), array['resolve_report', 'set_wish_status'],
          'admins read the audit log');
select pg_temp.act_as('80000000-0000-0000-0000-0000000000ac');
select is((select count(*)::int from public.admin_actions), 0, 'moderators cannot read the audit table');
select is((select count(*)::int from public.admin_recent_actions()), 2, 'but see their own actions');

-- Spam monitoring
select pg_temp.server();
select public.log_abuse_event('spam', 'fanTreeA', null, repeat('ab', 32));
select public.log_abuse_event('rate_limited', 'fanTreeA', null, repeat('ab', 32));
select public.log_abuse_event('bot', 'fanTreeB', null, repeat('cd', 32));
select pg_temp.act_as('80000000-0000-0000-0000-00000000000b');
select throws_ok($$ select public.log_abuse_event('spam') $$, '42501', null, 'only the server logs refused attempts');
select throws_ok($$ select count(*) from public.abuse_events $$, '42501', null, 'which nobody reads directly');
select pg_temp.act_as('80000000-0000-0000-0000-0000000000ac');
select is((select sum(events)::int from public.admin_abuse_by_kind(7)), 3, 'refused attempts by kind');
select results_eq($$ select source, events from public.admin_abuse_sources(7) $$,
                  $$ values ('ababababab', 2), ('cdcdcdcdcd', 1) $$, 'sources: a short hash, never an address');
select results_eq($$ select tree_slug, events from public.admin_abuse_targets(7) $$,
                  $$ values ('fanTreeA', 2), ('fanTreeB', 1) $$, 'targeted trees');

select pg_temp.set_clock('2026-12-26 10:00+00');
-- Leftovers from other local test runs would crowd the signal list: move them out of the window (rolled back).
select pg_temp.me();
update public.wish_contents set created_at = created_at - interval '60 days';
select pg_temp.wish('80000000-0000-0000-0000-000000000010', 'BUY CHEAP STUFF', 'signed', 'Zed', 'fanTreeA');
select pg_temp.wish('80000000-0000-0000-0000-000000000010', 'buy  cheap stuff', 'signed', 'Zed', 'fanTreeB');
select pg_temp.wish('80000000-0000-0000-0000-000000000010', 'Merry Christmas from Zed', 'signed', 'Zed', 'fanTreeB');
select throws_ok($$ select pg_temp.wish('80000000-0000-0000-0000-000000000010', 'BUY CHEAP STUFF', 'signed', 'Zed', 'fanTreeA') $$,
                 'P0001', 'DUPLICATE_WISH', 'the same text twice on one tree is already refused');
select pg_temp.me();
insert into public.trees (owner_id, slug, template_id, title, owner_name) values ('80000000-0000-0000-0000-00000000000b', 'fanTreeC', 'classic-pine', 'Leo''s', 'Leo');
select pg_temp.wish('80000000-0000-0000-0000-000000000010', 'Buy Cheap Stuff', 'signed', 'Zed', 'fanTreeC');
select pg_temp.act_as('80000000-0000-0000-0000-0000000000ac');
select results_eq($$ select signal, trees from public.admin_spam_signals(7) where signal = 'repeated_text' and lower(regexp_replace(sample, '\s+', ' ', 'g')) = 'buy cheap stuff' $$,
                  $$ values ('repeated_text', 3) $$, 'the same text on several trees is flagged');
select is(public.admin_remove_repeated_text((select sample from public.admin_spam_signals(7) where signal = 'repeated_text' and lower(regexp_replace(sample, '\s+', ' ', 'g')) = 'buy cheap stuff')), 3,
          'and removed everywhere in one go');

select is((select display_name from public.admin_list_wishes('all', 'fanTreeB') where id = pg_temp.wid('Merry Christmas from Zed')), null,
          'staff do not see who signed a sealed, unreported wish');

-- Admins: users
select pg_temp.act_as('80000000-0000-0000-0000-0000000000ad');
select is((select email from public.admin_list_users('zed')), 'zed@fans.dev', 'search users');
select is((select count(*)::int from public.admin_list_users(null, 'staff')), 2, 'filter staff');
select is((select wish_count from public.admin_list_users('zed')), 4, 'with how many wishes they wrote');
select throws_ok($$ select public.admin_set_user_role('80000000-0000-0000-0000-0000000000ad', 'user') $$, 'P0001', 'CANNOT_CHANGE_SELF',
                 'admins cannot demote themselves');
select lives_ok($$ select public.admin_set_user_suspended('80000000-0000-0000-0000-000000000010', true, 'spam') $$, 'suspend Zed');
select throws_ok($$ select pg_temp.wish('80000000-0000-0000-0000-000000000010', 'Again') $$, 'P0001', 'ACCOUNT_SUSPENDED',
                 'suspended accounts cannot write wishes');
select throws_ok($$ insert into public.trees (owner_id, template_id, title, owner_name) values ('80000000-0000-0000-0000-000000000010', 'classic-pine', 'x', 'x') $$,
                 'P0001', 'ACCOUNT_SUSPENDED', 'or create trees');
select is(public.admin_remove_user_wishes('80000000-0000-0000-0000-000000000010', 'spam'), 1, 'remove what is left of Zed''s wishes');
select lives_ok($$ select public.admin_set_user_role('80000000-0000-0000-0000-0000000000ac', 'user') $$, 'demote Max');
select pg_temp.act_as('80000000-0000-0000-0000-0000000000ac');
select throws_ok($$ select * from public.admin_overview() $$, 'P0001', 'FORBIDDEN', 'Max no longer gets in');
select pg_temp.act_as('80000000-0000-0000-0000-0000000000ad');
select public.admin_set_user_role('80000000-0000-0000-0000-0000000000ac', 'moderator');
select throws_ok($$ select public.admin_prepare_user_deletion('80000000-0000-0000-0000-0000000000ad') $$, 'P0001', 'CANNOT_CHANGE_SELF',
                 'admins cannot delete themselves');

-- Suspended staff lose their powers
select public.admin_set_user_suspended('80000000-0000-0000-0000-0000000000ac', true, 'holiday');
select pg_temp.act_as('80000000-0000-0000-0000-0000000000ac');
select throws_ok($$ select * from public.admin_overview() $$, 'P0001', 'FORBIDDEN', 'a suspended moderator has no access');
select pg_temp.act_as('80000000-0000-0000-0000-0000000000ad');
select public.admin_set_user_suspended('80000000-0000-0000-0000-0000000000ac', false);

-- Admins: trees
select is((select title from public.admin_list_trees('fantreeb')), 'Olga''s other tree', 'search trees');
select lives_ok($$ select public.admin_set_tree_suspended(pg_temp.tid('fanTreeB'), true, 'reported') $$, 'suspend a tree');
select pg_temp.visitor();
select is((select count(*)::int from public.get_public_tree('fanTreeB')), 0, 'a suspended tree is gone for visitors');
select throws_ok($$ select * from public.get_tree_wishes('fanTreeB') $$, 'P0001', 'TREE_NOT_FOUND', 'and its wishes');
select pg_temp.act_as('80000000-0000-0000-0000-00000000000a');
select results_eq($$ select is_suspended, is_open from public.get_public_tree('fanTreeB') $$, $$ values (true, false) $$,
                  'its owner still sees it, closed and marked suspended');
select throws_ok($$ select public.set_tree_accepting_wishes('fanTreeB', true) $$, 'P0001', 'TREE_SUSPENDED', 'and cannot reopen it');
select is((select payload ->> 'kind' from public.get_my_notifications() where type = 'system' limit 1), 'tree_suspended', 'the owner is told');
select lives_ok($$ select public.set_tree_accepting_wishes('fanTreeA', false) $$, 'owners close their own trees');
select lives_ok($$ select public.set_tree_accepting_wishes('fanTreeA', true) $$, 'and reopen them');
select pg_temp.act_as('80000000-0000-0000-0000-0000000000ad');
select lives_ok($$ select public.admin_delete_tree(pg_temp.tid('fanTreeC'), 'spam tree') $$, 'delete a tree');
select pg_temp.me();
select is((select count(*)::int from public.trees where slug = 'fanTreeC'), 0, 'gone, with its wishes');

select pg_temp.me();
select * from finish();
rollback;
