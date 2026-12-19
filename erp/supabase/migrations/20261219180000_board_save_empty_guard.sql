-- 2026-12-19 화이트보드: 내용이 있는 보드를 빈 그림으로 덮어쓰지 않음
-- 화면을 닫는 순간(자동 저장 2~9초 안) 편집기가 빈 그림을 돌려줘 보드가 통째로 빈 보드로 저장되던 것.
-- 화면 쪽(BoardEditorCore)은 마지막으로 받은 그림으로 저장하도록 고쳤고, 이 검사는 업데이트 전 화면에서도 막기 위한 것.
-- 지운 요소는 '지움 표시'로 함께 저장되므로, 정상적으로 모두 지운 보드는 요소 배열이 비지 않음.
create or replace function public.board_save(p_id uuid, p_scene jsonb, p_version int)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare v int; cur record;
begin
  if coalesce(jsonb_typeof(p_scene->'elements'), 'null') <> 'array' or jsonb_array_length(p_scene->'elements') = 0 then
    if exists (select 1 from public.project_boards b, jsonb_array_elements(coalesce(b.scene->'elements', '[]'::jsonb)) e
                where b.id = p_id and not coalesce((e->>'isDeleted')::boolean, false)) then
      raise exception '빈 그림으로 덮어쓰지 않았습니다. 보드 내용은 그대로입니다.' using errcode = '22023';
    end if;
  end if;
  update public.project_boards set scene = p_scene, version = version + 1, updated_by = auth.uid(), guest_editor = null, updated_at = now()
   where id = p_id and version = p_version
  returning version into v;
  if v is not null then return jsonb_build_object('ok', true, 'version', v); end if;
  select b.version, b.scene, b.updated_at, coalesce(b.guest_editor, pr.name, '') as who into cur
    from public.project_boards b left join public.profiles pr on pr.id = b.updated_by where b.id = p_id;
  if not found then raise exception '보드를 찾을 수 없습니다.' using errcode = '22023'; end if;
  return jsonb_build_object('ok', false, 'version', cur.version, 'scene', cur.scene, 'updated_at', cur.updated_at, 'updated_by_name', cur.who);
end $$;
