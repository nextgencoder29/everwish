-- =============================================================================
-- Everwish 0004 · Trees and tree customizations
-- Trees are private-by-link: there is NO public SELECT policy, so the table
-- cannot be enumerated. Visitors read a tree only through get_public_tree(slug).
-- =============================================================================

create table public.trees (
  id                uuid primary key default gen_random_uuid(),
  slug              text not null unique default public.generate_slug()
                      check (slug ~ '^[2-9a-zA-Z]{6,16}$'),
  owner_id          uuid not null references public.profiles (id) on delete cascade,
  template_id       text not null references public.tree_templates (id) on update cascade,
  title             text not null check (char_length(trim(title)) between 1 and 40),
  owner_name        text not null check (char_length(trim(owner_name)) between 1 and 30),
  reveal_at         timestamptz not null default public.default_reveal_at(),
  closes_at         timestamptz,
  accepting_wishes  boolean not null default true,
  wish_count        int not null default 0 check (wish_count >= 0),  -- slots allocated (also drives pagination)
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint trees_closes_after_creation check (closes_at is null or closes_at > created_at)
);

create index trees_owner_id_idx    on public.trees (owner_id, created_at desc);
create index trees_template_id_idx on public.trees (template_id);

create trigger set_updated_at before update on public.trees
  for each row execute function public.set_updated_at();

create table public.tree_customizations (
  tree_id         uuid primary key references public.trees (id) on delete cascade,
  background_id   text not null default 'snowy-cabin-night' references public.backgrounds (id) on update cascade,
  music_track_id  text default 'everwish-theme' references public.music_tracks (id) on update cascade on delete set null,
  lights_enabled  boolean not null default true,
  music_autoplay  boolean not null default true,
  -- forward-compatible bag for design options not yet modelled (toppers, effects …)
  settings        jsonb not null default '{}'::jsonb check (jsonb_typeof(settings) = 'object'),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index tree_customizations_background_idx on public.tree_customizations (background_id);
create index tree_customizations_music_idx      on public.tree_customizations (music_track_id);

create trigger set_updated_at before update on public.tree_customizations
  for each row execute function public.set_updated_at();

-- Every tree gets its customization row automatically.
create function public.handle_new_tree()
returns trigger language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.tree_customizations (tree_id) values (new.id);
  return new;
end;
$$;

create trigger on_tree_created after insert on public.trees
  for each row execute function public.handle_new_tree();

-- ---------- RLS ---------------------------------------------------------------
alter table public.trees               enable row level security;
alter table public.tree_customizations enable row level security;

-- Owners (registered accounts only; guests cannot own trees).
create policy "trees: owner reads own" on public.trees
  for select to authenticated using (owner_id = (select auth.uid()));

create policy "trees: registered users create own" on public.trees
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and not public.is_guest());

create policy "trees: owner updates own" on public.trees
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create policy "trees: owner deletes own" on public.trees
  for delete to authenticated using (owner_id = (select auth.uid()));

create policy "customizations: owner reads" on public.tree_customizations
  for select to authenticated
  using (exists (select 1 from public.trees t where t.id = tree_id and t.owner_id = (select auth.uid())));

create policy "customizations: owner updates" on public.tree_customizations
  for update to authenticated
  using (exists (select 1 from public.trees t where t.id = tree_id and t.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.trees t where t.id = tree_id and t.owner_id = (select auth.uid())));

-- Column-level write permissions: system columns (slug, owner, counters) are immutable to clients.
revoke insert, update, delete, truncate on public.trees from anon, authenticated;
grant insert (owner_id, template_id, title, owner_name, reveal_at, closes_at) on public.trees to authenticated;
grant update (template_id, title, owner_name, reveal_at, closes_at, accepting_wishes) on public.trees to authenticated;
grant delete on public.trees to authenticated;

revoke insert, update, delete, truncate on public.tree_customizations from anon, authenticated;
grant update (background_id, music_track_id, lights_enabled, music_autoplay, settings) on public.tree_customizations to authenticated;

-- Visitors without a session read these only through functions, never directly.
revoke all on public.trees from anon;
revoke all on public.tree_customizations from anon;
