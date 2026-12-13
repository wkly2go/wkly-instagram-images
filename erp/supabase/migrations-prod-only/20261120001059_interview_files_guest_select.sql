do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'interview_files_guest_select') then
    create policy interview_files_guest_select on storage.objects for select to anon, authenticated
      using (bucket_id = 'interview-files' and public.interview_form_open((storage.foldername(name))[1]));
  end if;
end $$;;

