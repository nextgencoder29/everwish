-- =============================================================================
-- Everwish 0017 · Moderator role
-- Its own migration: a new enum value can only be used after it is committed.
--   user       everyone
--   moderator  admin dashboard: overview, wish moderation, reports, spam monitoring
--   admin      everything a moderator does, plus user and tree management
-- =============================================================================
alter type public.user_role add value if not exists 'moderator' before 'admin';
