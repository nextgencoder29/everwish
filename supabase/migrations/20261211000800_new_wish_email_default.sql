-- New-wish emails default to "Right away" instead of "Off".
-- Applies to everyone who never saved a choice; anyone who picked Off keeps it.
alter table public.notification_preferences alter column new_wish_email set default 'instant';

create or replace function public.route_notification()
returns trigger language plpgsql security definer
set search_path = ''
as $$
declare
  p public.notification_preferences%rowtype;
  v_email public.email_frequency := 'off';
  v_in_app boolean := true;
begin
  select * into p from public.notification_preferences where user_id = new.user_id;
  if not found then
    -- No saved choice: new-wish emails go out right away, for accounts with a real email address.
    p.new_wish_in_app := true;
    p.new_wish_email := case when exists (select 1 from auth.users u
                                           where u.id = new.user_id and coalesce(u.email, '') <> '' and not coalesce(u.is_anonymous, false))
                             then 'instant'::public.email_frequency else 'off'::public.email_frequency end;
    p.christmas_in_app := true; p.christmas_email := false; p.report_updates_in_app := true;
  end if;

  case new.type
    when 'new_wish' then v_in_app := p.new_wish_in_app; v_email := p.new_wish_email;
    when 'tree_revealed' then v_in_app := p.christmas_in_app; v_email := case when p.christmas_email then 'instant' else 'off' end;
    when 'report_update' then v_in_app := p.report_updates_in_app;
    else null;
  end case;

  if v_email <> 'off' then
    insert into public.notification_emails (user_id, type, tree_id, payload, frequency)
    values (new.user_id, new.type, new.tree_id, new.payload, v_email);
  end if;
  if not v_in_app then
    return null;
  end if;
  return new;
end;
$$;

create or replace function public.get_notification_preferences()
returns table (new_wish_in_app boolean, new_wish_email public.email_frequency, christmas_in_app boolean,
               christmas_email boolean, report_updates_in_app boolean, has_email boolean)
language sql stable security definer
set search_path = ''
as $$
  select coalesce(p.new_wish_in_app, true), coalesce(p.new_wish_email, case when coalesce(u.email, '') <> '' and not coalesce(u.is_anonymous, false)
                                    then 'instant'::public.email_frequency else 'off'::public.email_frequency end),
         coalesce(p.christmas_in_app, true),
         coalesce(p.christmas_email, false), coalesce(p.report_updates_in_app, true),
         coalesce(u.email, '') <> '' and not coalesce(u.is_anonymous, false)
    from auth.users u
    left join public.notification_preferences p on p.user_id = u.id
   where u.id = (select auth.uid())
$$;

create or replace function public.set_notification_preferences(
  p_new_wish_in_app boolean, p_new_wish_email public.email_frequency, p_christmas_in_app boolean,
  p_christmas_email boolean, p_report_updates_in_app boolean
)
returns void language plpgsql volatile security definer
set search_path = ''
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null or public.is_guest()
     or exists (select 1 from auth.users u where u.id = v_uid and (u.is_anonymous or u.email is null)) then
    raise exception using errcode = 'P0001', message = 'REGISTERED_ACCOUNT_REQUIRED';
  end if;
  insert into public.notification_preferences as n
    (user_id, new_wish_in_app, new_wish_email, christmas_in_app, christmas_email, report_updates_in_app)
  values (v_uid, coalesce(p_new_wish_in_app, true), coalesce(p_new_wish_email, 'instant'), coalesce(p_christmas_in_app, true),
          coalesce(p_christmas_email, false), coalesce(p_report_updates_in_app, true))
  on conflict (user_id) do update set
    new_wish_in_app = excluded.new_wish_in_app, new_wish_email = excluded.new_wish_email,
    christmas_in_app = excluded.christmas_in_app, christmas_email = excluded.christmas_email,
    report_updates_in_app = excluded.report_updates_in_app;
  -- Emails no longer wanted are not sent.
  update public.notification_emails set status = 'skipped'
   where user_id = v_uid and status = 'pending'
     and ((type = 'new_wish' and (coalesce(p_new_wish_email, 'instant') = 'off' or frequency <> p_new_wish_email))
          or (type = 'tree_revealed' and not coalesce(p_christmas_email, false)));
end;
$$;
