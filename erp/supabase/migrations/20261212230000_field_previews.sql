-- Field photo previews (2026-12-12 '사진보기 오류'): Drive thumbnails of private files cannot be shown in a team member's
-- browser, so every thumbnail fell back to downloading the 4~5MB original. Small previews (<= 640px JPEG, named by the
-- Drive file id) are kept in a private bucket instead. Originals stay in Drive only.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('field-previews', 'field-previews', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

create policy field_previews_read on storage.objects for select to authenticated
  using (bucket_id = 'field-previews' and (select public.is_active_member()));
create policy field_previews_add on storage.objects for insert to authenticated
  with check (bucket_id = 'field-previews' and (select public.is_active_member()) and name ~ '^[A-Za-z0-9_-]{10,80}\.jpg$');
