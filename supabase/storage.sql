-- Private photo / brochure-page storage for the private collection.
-- Run once in this project's Supabase SQL Editor, after private_collection.sql.
--
-- The bucket is PRIVATE and has no storage policies, so nobody can list or read it with the
-- public (anon) key. Only the server, with the service key, makes short-lived links:
--   * upload links for the signed-in admin (one file each),
--   * read links (1 hour) for people who open a valid private link.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pc-images', 'pc-images', false, 15728640, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- Check: should return one row with public = false.
select id, public, file_size_limit, allowed_mime_types from storage.buckets where id = 'pc-images';
