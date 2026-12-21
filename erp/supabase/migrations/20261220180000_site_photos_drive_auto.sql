-- 현장 실측 사진 → 프로젝트 드라이브 자동 저장 (2026-12-20 대표 '현장 실측 사진 드라이브 자동 저장 진행해, 모두 너가 진행해')
--   규칙(2026-12-13 '구글 드라이브 ↔ 인트라넷은 무조건 연동'): 인트라넷 보관함(site-photos)은 미리보기 · 임시 사본, 정본은 프로젝트 드라이브
--   저장 자리: <프로젝트 폴더>/03.현장일보/01.현장사진/<YYMMDD>_실측사진/{원본, 치수선}  (YYMMDD = 사진을 올린 날 · 한국 시각)
--   - 원본: 올리고 30분 뒤(그새 다른 프로젝트로 옮길 수 있으니) 그대로 복사
--   - 치수선: 치수 선을 그린 사진은 화면(브라우저)이 앱과 같은 모양으로 그림 파일을 만들어 보관함에 두고(site_photo_marked),
--     마지막으로 그린 지 10분 지나면 복사. 치수를 고치면 새 파일 '<이름>_수정MMDD-HHMM' 을 하나 더 만듦(전 파일은 그대로)
--   - 드라이브에는 새 폴더 · 새 파일만 만든다(기존 파일 고치기 · 지우기 없음). 11/13 손으로 올린 하이브 사진처럼 같은 내용(md5)이
--     이미 그 폴더에 있으면 올리지 않고 그 파일을 기록만 함
--   - 사진을 다른 프로젝트로 옮기면 새 프로젝트 폴더에도 복사(전 프로젝트의 사본은 그대로)

-- 치수선 그림 (화면이 만든 것 · 사진마다 최신 하나)
create table if not exists public.site_photo_marked (
  photo_id uuid primary key references public.site_photos(id) on delete cascade,
  path text not null,
  marks jsonb not null,
  rendered_at timestamptz not null default now()
);
alter table public.site_photo_marked enable row level security;
create policy site_photo_marked_read on public.site_photo_marked for select to authenticated using ((select public.is_active_member()));
create policy site_photo_marked_insert on public.site_photo_marked for insert to authenticated with check ((select public.is_active_member()));
create policy site_photo_marked_update on public.site_photo_marked for update to authenticated using ((select public.is_active_member())) with check ((select public.is_active_member()));
revoke all on public.site_photo_marked from anon;

-- 드라이브 복사 기록 (서버 함수만 씀 · 화면은 읽기만)
create table if not exists public.site_photo_drive (
  photo_id uuid primary key references public.site_photos(id) on delete cascade,
  project_id uuid,
  folder_id text,
  orig_file_id text,
  orig_name text,
  marked_file_id text,
  marked_marks jsonb,
  tries integer not null default 0,
  last_error text,
  copied_at timestamptz,
  updated_at timestamptz not null default now()
);
alter table public.site_photo_drive enable row level security;
create policy site_photo_drive_read on public.site_photo_drive for select to authenticated using ((select public.is_active_member()));
revoke all on public.site_photo_drive from anon;
revoke insert, update, delete on public.site_photo_drive from authenticated;

-- 화면이 치수선 그림을 만들어야 할 사진 (치수가 있고, 그림이 없거나 지금 치수와 다름 · 드라이브에 같은 치수로 이미 있는 것은 뺌)
create or replace function public.site_marked_pending(p_project uuid default null, p_limit integer default 4)
returns table (id uuid, project_id uuid, path text, marks jsonb)
language sql stable security invoker set search_path = '' as $$
  select s.id, s.project_id, s.path, s.marks
    from public.site_photos s
    left join public.site_photo_marked m on m.photo_id = s.id
   where jsonb_array_length(s.marks) > 0
     and (m.photo_id is null or m.marks is distinct from s.marks)
     and (p_project is null or s.project_id = p_project)
     and not exists (select 1 from public.site_photo_drive d
                      where d.photo_id = s.id and d.marked_file_id is not null and d.marked_marks = s.marks and d.project_id = s.project_id)
   order by s.updated_at desc
   limit least(greatest(coalesce(p_limit, 4), 1), 20)
$$;
revoke all on function public.site_marked_pending(uuid, integer) from public, anon;
grant execute on function public.site_marked_pending(uuid, integer) to authenticated;

-- 한 프로젝트의 드라이브 저장 상태 (화면 한 줄)
create or replace function public.site_drive_status(p_project uuid)
returns jsonb language sql stable security invoker set search_path = '' as $$
  select jsonb_build_object(
    'total', count(*),
    'orig', count(*) filter (where d.orig_file_id is not null and d.project_id = s.project_id),
    'marked_total', count(*) filter (where jsonb_array_length(s.marks) > 0),
    'marked', count(*) filter (where jsonb_array_length(s.marks) > 0 and d.marked_file_id is not null and d.project_id = s.project_id and d.marked_marks = s.marks),
    'failed', count(*) filter (where d.tries >= 5),
    'folder_id', (array_agg(d.folder_id order by s.created_at desc) filter (where d.folder_id is not null and d.project_id = s.project_id))[1],
    'last_at', max(d.copied_at))
    from public.site_photos s
    left join public.site_photo_drive d on d.photo_id = s.id
   where s.project_id = p_project
$$;
revoke all on function public.site_drive_status(uuid) from public, anon;
grant execute on function public.site_drive_status(uuid) to authenticated;

-- 서버 함수가 할 일 (서비스 계정만): 원본이 아직이거나 · 프로젝트가 바뀌었거나 · 새 치수선 그림이 자리 잡은 사진
--   5번 실패한 사진은 하루에 한 번만 다시
create or replace function public.site_photos_drive_queue(p_limit integer default 8)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(q), '[]'::jsonb) from (
    select s.id, s.project_id, s.path, s.marks, s.created_at, p.code, p.drive_url,
           d.project_id as drive_project_id, d.folder_id, d.orig_file_id, d.orig_name, d.marked_file_id, d.marked_marks,
           coalesce(d.tries, 0) as tries,
           m.path as marked_path, m.marks as marked_render_marks, m.rendered_at
      from public.site_photos s
      join public.projects p on p.id = s.project_id
      left join public.site_photo_drive d on d.photo_id = s.id
      left join public.site_photo_marked m on m.photo_id = s.id
     where p.drive_url ~ '/folders/[A-Za-z0-9_-]{10,}'
       and s.created_at < now() - interval '30 minutes'
       and (coalesce(d.tries, 0) < 5 or d.updated_at < now() - interval '1 day')
       and (d.photo_id is null or d.orig_file_id is null or d.project_id is distinct from s.project_id
            or (m.photo_id is not null and m.marks = s.marks and m.rendered_at < now() - interval '10 minutes'
                and d.marked_marks is distinct from m.marks))
     order by s.created_at
     limit least(greatest(coalesce(p_limit, 8), 1), 20)
  ) q
$$;
revoke all on function public.site_photos_drive_queue(integer) from public, anon, authenticated;
grant execute on function public.site_photos_drive_queue(integer) to service_role;

-- 10분마다: 할 일이 있을 때만 서버 함수를 부름
create or replace function private.site_photos_drive_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if jsonb_array_length(public.site_photos_drive_queue(1)) = 0 then
    return null;
  end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/site-photos-drive-auto',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
end $$;
revoke all on function private.site_photos_drive_tick() from public, anon, authenticated;

select cron.schedule('site_photos_drive', '1,11,21,31,41,51 * * * *', 'select private.site_photos_drive_tick()');

-- 실사용 확인 목록에 한 줄
insert into public.usage_checks (key, area, device, who, title, steps, expect, path, since, sort) values
  ('site-measure-drive', '휴대폰 촬영 · 현장 사진', '휴대폰', '누구나', '실측 사진과 치수선 사진이 드라이브에 저절로 저장되는지', E'''현장'' › ''사진 실측'' 탭에서 프로젝트를 고르고 사진을 한 장 올립니다.\n그 사진을 눌러 치수 선을 하나 긋고 값을 적은 뒤 ''저장''을 누릅니다.\n1시간쯤 뒤 같은 화면 위쪽의 ''드라이브 자동 저장'' 줄과 ''폴더 열기''를 봅니다.', '드라이브 ''03.현장일보 › 01.현장사진 › 오늘날짜_실측사진''의 ''원본''에 사진이, ''치수선''에 치수가 그려진 사진이 있습니다.', '/site', '2026-12-20', 15)
on conflict (key) do update set area = excluded.area, device = excluded.device, who = excluded.who, title = excluded.title,
  steps = excluded.steps, expect = excluded.expect, path = excluded.path, since = excluded.since, sort = excluded.sort;
