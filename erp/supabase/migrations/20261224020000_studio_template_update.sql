-- 콘텐츠 제작실 › 저장한 템플릿 고치기 (2026-12-23 대표 '여러가지 템플릿을 저장해서 제작하는 방식도 좋은거 같아 캔바모델을 검토해봐')
--  이름을 바꾸거나, p_body 를 주면 내용까지 새것으로. 만든 사람과 관리자만. 이 템플릿으로 이미 만든 콘텐츠는 바뀌지 않는다.
create function public.studio_template_update(p_id uuid, p_name text, p_body jsonb default null)
returns void language plpgsql security definer set search_path = '' as $$
declare v_me uuid := (select auth.uid()); t public.studio_templates;
begin
  if not private.review_person(v_me) then raise exception '템플릿을 고칠 수 없는 계정입니다.' using errcode = '42501'; end if;
  select * into t from public.studio_templates where id = p_id and removed_at is null for update;
  if not found then raise exception '이미 지웠거나 없는 템플릿입니다.' using errcode = '22023'; end if;
  if not (select public.is_admin()) and t.created_by is distinct from v_me then raise exception '만든 사람과 관리자만 고칠 수 있습니다.' using errcode = '42501'; end if;
  if coalesce(char_length(btrim(p_name)), 0) not between 1 and 60 then raise exception '템플릿 이름을 60자 안으로 적어 주세요.' using errcode = '22023'; end if;
  if exists (select 1 from public.studio_templates where kind = t.kind and id <> p_id and lower(btrim(name)) = lower(btrim(p_name)) and removed_at is null) then
    raise exception '같은 이름의 템플릿이 있습니다. 다른 이름을 적어 주세요.' using errcode = '22023';
  end if;
  update public.studio_templates set name = btrim(p_name), body = coalesce(p_body, body) where id = p_id;
end $$;
revoke all on function public.studio_template_update(uuid, text, jsonb) from public, anon;
grant execute on function public.studio_template_update(uuid, text, jsonb) to authenticated;

insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('studio-template-table', '마케팅', 'PC', '모두', '구글 시트에 채운 표로 콘텐츠 여러 개를 만들 수 있는지',
   E'콘텐츠 제작실 › 제작 › 캐러셀 › ''템플릿 고르기''에서 하나를 고르고 ''표로 여러 개 만들기''를 누릅니다.\n''표 복사''를 누르고 빈 구글 시트에 붙여넣어 두 열을 채웁니다.\n시트의 표를 모두 골라 복사해 화면에 붙여넣고 ''2개 만들기''를 누릅니다.',
   '이번 주 목록에 콘텐츠 두 개가 생기고, 시트에 적은 글이 줄 바꿈까지 그대로 들어 있습니다.', '/review?m=carousel&pick=1', '2026-12-23', 1271)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
