"""Builds supabase/setup/everwish-database-setup.sql from supabase/migrations/.

One file to paste into the Supabase SQL Editor for a new project, as an
alternative to `supabase db push`. Re-run after adding a migration:
    python3 scripts/build-setup-sql.py
"""
import glob
import os

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
files = sorted(glob.glob(os.path.join(ROOT, "supabase/migrations/*.sql")))
HEADER = """-- Everwish: complete database setup for a NEW, EMPTY Supabase project.
--
-- How to use (no terminal needed):
--   Supabase dashboard -> SQL Editor -> New query -> paste this whole file -> Run.
--
-- Generated from supabase/migrations/ by scripts/build-setup-sql.py; do not edit by hand.
-- It runs in one transaction: if anything fails, nothing is changed.
-- It also records each migration as applied, so `supabase db push` later
-- only runs migrations added after this file.
-- Run it once. On a project that already has the tables it stops with an error.

begin;
"""
parts = [HEADER]
for path in files:
    name = os.path.basename(path)
    body = open(path).read().rstrip()
    bar = "-- " + "=" * 68
    parts.append(f"\n{bar}\n-- {name}\n{bar}\n\n{body}\n")
rows = ",\n".join("  ('%s', '%s')" % tuple(os.path.basename(p)[:-4].split("_", 1)) for p in files)
parts.append(f"""
-- Record the migrations as applied (what `supabase db push` checks)
create schema if not exists supabase_migrations;
create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);
insert into supabase_migrations.schema_migrations (version, name) values
{rows}
on conflict (version) do nothing;

commit;
""")
out = os.path.join(ROOT, "supabase/setup/everwish-database-setup.sql")
os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, "w").write("".join(parts))
print(f"wrote {out} from {len(files)} migrations")
