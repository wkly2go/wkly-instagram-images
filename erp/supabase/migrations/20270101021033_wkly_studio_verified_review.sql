alter table private.wkly_editor_jobs add column answer_hash text;
create function public.wkly_editor_receipt(p_job uuid, p_answer text, p_provider text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if coalesce(p_answer,'') !~ '^[a-f0-9]{64}$' then return false; end if;
 if p_job is null then
  return exists(select 1 from private.wkly_editor_jobs where state='done' and answer_hash=p_answer and provider<>p_provider and created_at>now()-interval '1 hour' and source<>'wkly-review');
 end if;
 update private.wkly_editor_jobs set answer_hash=p_answer where id=p_job and answer_hash is null and state='done' and provider=p_provider and source<>'wkly-review';
 return found;
end$$;
revoke all on function public.wkly_editor_receipt(uuid,text,text) from public,anon,authenticated;
grant execute on function public.wkly_editor_receipt(uuid,text,text) to service_role;
