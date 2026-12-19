-- 2026-12-19 화이트보드 목록 · 미리보기 정리
-- ① 목록: 요소 수만 필요한데 보드마다 그림 전체(scene->elements · 보드당 수백 KB)를 받아 화면에서 세고 있었음
--    → 서버가 세어 숫자만 줌 (계산 칸 · select=…,count:board_live_count)
create or replace function public.board_live_count(b public.project_boards)
returns integer
language sql
stable
set search_path = ''
as $$
  select case when jsonb_typeof(b.scene -> 'elements') = 'array'
    then (select count(*)::int from jsonb_array_elements(b.scene -> 'elements') as e where coalesce(e ->> 'isDeleted', 'false') <> 'true')
    else 0 end
$$;
revoke all on function public.board_live_count(public.project_boards) from public, anon;
grant execute on function public.board_live_count(public.project_boards) to authenticated, service_role;

-- ② 미리보기 그림(AI 연결에 보여 주는 보드 그림 · <보드 id>/preview-<x>.jpg): 보드를 열 때마다 새 파일이 생기고 지워지지 않았음
--    → 새 그림을 올린 화면이 그 보드의 지난 미리보기만 지울 수 있게 (붙인 사진 · 도면은 여전히 지울 수 없음)
do $$ begin
  if not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname = 'project_boards_obj_preview_delete') then
    create policy project_boards_obj_preview_delete on storage.objects for delete to authenticated
      using (bucket_id = 'project-boards' and (select public.is_active_member()) and name ~ '^[0-9a-f-]{36}/preview-[0-9a-z]+[.]jpg$');
  end if;
end $$;
