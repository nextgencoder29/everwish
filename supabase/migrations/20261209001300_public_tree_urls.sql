-- =============================================================================
-- Public tree URLs: /tree/{username} and /tree/{username}/{tree}
--
-- resolve_public_tree(username, slug) maps a public URL to a tree:
--   * slug null  → the owner's most recently published tree
--   * slug given → that tree, only if it belongs to that username
-- Usernames match case-insensitively; the canonical (stored) username is
-- returned so the app can redirect to one canonical URL.
-- Returns no row when nothing matches (the page then shows "not found").
-- Callable by everyone, signed out included: it exposes only what the URL
-- already says (username + public tree id).
-- =============================================================================

create function public.resolve_public_tree(p_username text, p_slug text default null)
returns table (username text, slug text)
language sql stable security definer
set search_path = ''
as $$
  select p.username, t.slug
    from public.profiles p
    join public.trees t on t.owner_id = p.id
   where p.username = lower(trim(p_username))
     and (p_slug is null or t.slug = p_slug)
   order by t.created_at desc, t.id
   limit 1
$$;

revoke execute on function public.resolve_public_tree(text, text) from public;
grant execute on function public.resolve_public_tree(text, text) to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Retired catalog items stay readable.
-- A design, background, decoration, music track or wish card that is retired
-- (is_active = false) must keep rendering on the trees and wishes that already
-- use it. Catalog rows are public metadata about public artwork, so everyone may
-- read every row; the pickers filter on is_active, and every write path
-- (publish_tree, save_tree_customization, create_wish) still rejects retired items.
-- -----------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['tree_templates','backgrounds','decorations','wish_designs','music_tracks'] loop
    execute format('drop policy "catalog: anyone reads active items" on public.%I', t);
    execute format('create policy "catalog: anyone reads the catalog" on public.%I for select to anon, authenticated using (true)', t);
  end loop;
end $$;
