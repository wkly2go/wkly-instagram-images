alter table public.project_boards add column if not exists preview_want jsonb;
alter table public.project_boards add column if not exists preview_page text;
create or replace function public.board_preview_put(p_id uuid, p_path text, p_version int, p_page text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_member() then raise exception '팀원만 쓸 수 있습니다.' using errcode = '42501'; end if;
  if p_path is null or p_path !~ ('^' || p_id::text || '/preview-[0-9a-z]+\.jpg$') then raise exception '그림 경로가 맞지 않습니다.' using errcode = '22023'; end if;
  update public.project_boards set preview_path = p_path, preview_version = p_version, preview_at = now(), preview_page = nullif(left(coalesce(p_page, ''), 80), '')
   where id = p_id;
end $$;
revoke all on function public.board_preview_put(uuid, text, int, text) from public, anon;
grant execute on function public.board_preview_put(uuid, text, int, text) to authenticated;
notify pgrst, 'reload schema';;

