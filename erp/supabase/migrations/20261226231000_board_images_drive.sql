-- 사람이 위클리 보드에 넣은 사진을 프로젝트 드라이브에 자동 저장 (2026-12-26 · 드라이브 ↔ 인트라넷 연동 규칙의 남은 곳)
-- 서버만 쓰고 읽는 기록 (화면에서는 쓰지 않음 — 정책 없이 잠금)
create table if not exists public.board_image_drive (
  path text primary key,
  board_id uuid not null references public.project_boards (id) on delete cascade,
  project_id uuid not null references public.projects (id) on delete cascade,
  file_id text,
  tries integer not null default 0,
  last_error text,
  updated_at timestamptz not null default now()
);
create index if not exists board_image_drive_board_idx on public.board_image_drive (board_id);
create index if not exists board_image_drive_project_idx on public.board_image_drive (project_id);
alter table public.board_image_drive enable row level security;
revoke all on table public.board_image_drive from anon, authenticated;

-- 사람이 넣은 사진만: 편집기가 붙이는 이름은 40자리 16진수 · 디자인 칸에서 고친 사진은 ph…  (피그마 figma-… · 미리보기 preview-… 는 빠짐)
create or replace function public.board_images_drive_queue(p_limit integer default 5)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(q), '[]'::jsonb) from (
    select o.name as path, split_part(o.name, '.', 1) as key, b.id as board_id, b.project_id, b.title, p.drive_url,
           o.metadata ->> 'mimetype' as mime, o.created_at, coalesce(d.tries, 0) as tries
      from storage.objects o
      join public.project_boards b on b.id::text = split_part(o.name, '/', 1)
      join public.projects p on p.id = b.project_id
      left join public.board_image_drive d on d.path = o.name
     where o.bucket_id = 'project-boards'
       and split_part(o.name, '/', 2) ~ '^([0-9a-f]{40}|ph[0-9A-Za-z]+)\.(jpg|png|webp|gif)$'
       and p.drive_url ~ '/folders/[A-Za-z0-9_-]{10,}'
       and o.created_at < now() - interval '30 minutes'
       and d.file_id is null
       and (coalesce(d.tries, 0) < 5 or d.updated_at < now() - interval '1 day')
     order by o.created_at
     limit least(greatest(coalesce(p_limit, 5), 1), 10)
  ) q
$$;
revoke all on function public.board_images_drive_queue(integer) from public, anon, authenticated;
grant execute on function public.board_images_drive_queue(integer) to service_role;

-- 두 곳을 한 함수가 맡음 (인터뷰 자료만 부르던 예약은 바꿔 끼움)
create or replace function private.drive_auto_save_tick()
returns bigint language plpgsql security definer set search_path = '' as $$
declare v_key text;
begin
  if jsonb_array_length(public.interview_files_drive_queue(1)) = 0 and jsonb_array_length(public.board_images_drive_queue(1)) = 0 then return null; end if;
  select decrypted_secret into v_key from vault.decrypted_secrets where name = 'GDRIVE_SYNC_KEY';
  if v_key is null then return null; end if;
  return net.http_post(
    url := 'https://hophgcpszenrvchvbkav.supabase.co/functions/v1/drive-auto-save',
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-sync-key', v_key),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000);
end $$;
revoke all on function private.drive_auto_save_tick() from public, anon, authenticated;
select cron.unschedule('interview_files_drive') where exists (select 1 from cron.job where jobname = 'interview_files_drive');
drop function if exists private.interview_files_drive_tick();
select cron.schedule('drive_auto_save', '3,13,23,33,43,53 * * * *', 'select private.drive_auto_save_tick()');
