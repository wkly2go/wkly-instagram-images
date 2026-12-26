-- 팝업 이미지 사용 허락을 한 번만 적기 (2026-12-26 · 팝업 스케줄의 popups.permit 과 한 주 자동 생성의 auto_permits 를 DB 안에서 이음)
--  같은 팝업인지는 시작일과 이름으로 봄(auto_popups 에는 홈페이지 글 번호가 없음)
--  - 팝업 스케줄 '허락' → 자동 생성 '허락 받음' · '거절' → '쓰지 않음' · 그 밖으로 되돌리면 '허락 받음'을 지움
--  - 자동 생성 '허락 받음' → 팝업 스케줄 '허락' · 그것을 '쓰지 않음'으로 바꾸면 누르기 전 상태로
--  - '필요 없음'(더위클리가 찍은 사진)과 '요청함'은 브랜드 키비주얼의 허락이 아니므로 허락으로 치지 말 것
alter table public.popups add column if not exists permit_from text; -- 자동 생성 화면에서 '허락 받음'을 누르기 전 상태

create or replace function private.popup_same(p_title text)
returns text language sql immutable set search_path = '' as $$ select lower(regexp_replace(coalesce(p_title, ''), '[[:space:]]+', '', 'g')) $$;

-- 저장하기 전: 사람이 상태를 바꾸면 앞 상태 기억을 지우고, 이름 · 시작일이 정해질 때 이미 받은 허락이 있으면 가져옴
create or replace function private.popup_permit_pull()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.permit is distinct from old.permit and new.permit_from is not distinct from old.permit_from then new.permit_from := null; end if;
  if new.permit in ('요청 전', '요청함') and new.removed_at is null
     and (tg_op = 'INSERT' or new.starts is distinct from old.starts or private.popup_same(new.doc ->> 'title') <> private.popup_same(old.doc ->> 'title'))
     and exists (select 1 from public.auto_popups a join public.auto_permits k on k.slug = a.slug where k.ok and a.start_on = new.starts and private.popup_same(a.title) = private.popup_same(new.doc ->> 'title')) then
    new.permit_from := new.permit; new.permit := '허락'; new.permit_at := now();
  end if;
  return new;
end $$;
create or replace trigger popup_permit_pull before insert or update on public.popups for each row execute function private.popup_permit_pull();

-- 저장한 뒤: 팝업 스케줄에서 정한 것을 자동 생성으로
create or replace function private.popup_permit_push()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.removed_at is not null then return null; end if;
  if new.permit in ('허락', '거절') then
    if tg_op = 'UPDATE' and new.permit = old.permit and new.starts is not distinct from old.starts and private.popup_same(new.doc ->> 'title') = private.popup_same(old.doc ->> 'title') then return null; end if;
    insert into public.auto_permits (slug, title, ok, by_id, at)
      select a.slug, left(a.title, 200), new.permit = '허락', (select auth.uid()), now() from public.auto_popups a where a.start_on = new.starts and private.popup_same(a.title) = private.popup_same(new.doc ->> 'title')
    on conflict (slug) do update set ok = excluded.ok, by_id = excluded.by_id, at = excluded.at where auto_permits.ok <> excluded.ok;
    -- 기다리던 순례는 다음 차례에 바로 다시
    if found and new.permit = '허락' then update public.auto_slots set tried_at = null where line = 'tour' and status = '자료 기다림'; end if;
  elsif tg_op = 'UPDATE' and new.permit <> old.permit then
    delete from public.auto_permits k using public.auto_popups a where k.slug = a.slug and k.ok and a.start_on = new.starts and private.popup_same(a.title) = private.popup_same(new.doc ->> 'title');
  end if;
  return null;
end $$;
create or replace trigger popup_permit_push after insert or update on public.popups for each row execute function private.popup_permit_push();

-- 자동 생성에서 누른 것을 팝업 스케줄로
create or replace function private.auto_permit_push()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.ok then
    update public.popups p set permit_from = p.permit, permit = '허락', permit_at = now() from public.auto_popups a
     where a.slug = new.slug and p.removed_at is null and p.starts = a.start_on and private.popup_same(p.doc ->> 'title') = private.popup_same(a.title) and p.permit not in ('허락', '필요 없음');
  else
    update public.popups p set permit = p.permit_from, permit_from = null, permit_at = now() from public.auto_popups a
     where a.slug = new.slug and p.removed_at is null and p.starts = a.start_on and private.popup_same(p.doc ->> 'title') = private.popup_same(a.title) and p.permit = '허락' and p.permit_from is not null;
  end if;
  return null;
end $$;
create or replace trigger auto_permit_push after insert or update on public.auto_permits for each row execute function private.auto_permit_push();

-- 자동 생성이 팝업을 처음 찾았을 때 이미 정해 둔 것이 있으면 가져옴
create or replace function private.auto_popup_seen()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auto_permits (slug, title, ok, at)
    select new.slug, left(new.title, 200), bool_and(p.permit = '허락'), now() from public.popups p
     where p.removed_at is null and p.permit in ('허락', '거절') and p.starts = new.start_on and private.popup_same(p.doc ->> 'title') = private.popup_same(new.title) having count(*) > 0
  on conflict (slug) do nothing;
  return null;
end $$;
create or replace trigger auto_popup_seen after insert on public.auto_popups for each row execute function private.auto_popup_seen();
revoke all on function private.popup_same(text), private.popup_permit_pull(), private.popup_permit_push(), private.auto_permit_push(), private.auto_popup_seen() from public, anon, authenticated;
