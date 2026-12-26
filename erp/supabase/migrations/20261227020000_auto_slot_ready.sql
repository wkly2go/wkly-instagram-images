-- 한 주 자동 생성: 사람이 모자란 사진만 넣으면 바로 '확인 대기'로 (2026-12-27 대표 '손쉽게 클릭만으로 제작되고 배포하게 만들고')
-- 전에는 사진을 넣어도 서버가 3시간마다 다시 볼 때까지 '자료 기다림'이었음

-- 화면이 빈칸이 없다고 본 콘텐츠를 확인 대기로. 올리는 것은 여전히 검수자가 완성본을 보고 누른 자리만(auto_slot_approve)
create or replace function public.auto_slot_ready(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_active_member() then raise exception '팀원만 바꿀 수 있습니다.' using errcode = '42501'; end if;
  update public.auto_slots s set status = '확인 대기', wait = '{}', updated_at = now()
    from public.studio_items i where s.id = p_id and s.status = '자료 기다림' and i.id = s.studio_id and i.revision is distinct from s.made_rev;
  return found;
end $$;

-- 제작실에서 고치면 다음 차례(15분 안)에 다시 봄. 서버가 만들 때는 사람이 없어 걸리지 않음
create or replace function private.auto_slot_touched()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is not null then update public.auto_slots set tried_at = null where studio_id = new.id and status = '자료 기다림'; end if;
  return null;
end $$;
drop trigger if exists auto_slot_touched on public.studio_items;
create trigger auto_slot_touched after update of revision on public.studio_items for each row when (new.revision is distinct from old.revision) execute function private.auto_slot_touched();

revoke all on function public.auto_slot_ready(uuid), private.auto_slot_touched() from public, anon, authenticated;
grant execute on function public.auto_slot_ready(uuid) to authenticated;
notify pgrst, 'reload schema';

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('auto-week-fill', '마케팅', 'PC', '이보아 · 대표', '빈 사진을 채우고 이어서 확인하기',
   E'콘텐츠 제작실 › 제작을 엽니다.\n''채워 주시면 만들어지는 것''에서 ''사진 넣기''를 눌러 여러 장을 고릅니다.\n''준비된 N편 확인하고 배포''를 누릅니다.\n그림과 글을 보고 ''확인하고 … 배포''를 누릅니다.',
   '사진이 빈자리에 차례로 들어가고, 배포를 누르면 다음 편이 바로 열립니다.', '/review?s=make', '2026-12-27', 1340)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
