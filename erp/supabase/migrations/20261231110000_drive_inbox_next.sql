-- 수신방 정리가 새 파일을 못 보던 것 고침 (2026-12-31)
--  - 11/1 뒤 파일을 오래된 순으로 200개만 봐서, 넣지 않기로 한 파일(업체 수신 · 참고 · 사본)로 200칸이 차자 그 뒤 새 파일은 하나도 정리되지 않았음
--  → 최근 3일에 처음 본 문서 가운데 아직 정리하지 않은 것만 새것부터 (밀린 예전 파일은 정리하지 않음)
--  - 사진 · 영상은 뺌(한 번에 수백 장 · 현장 사진 화면에 이미 보임) · 폴더 이름은 풀어쓴 한글이어도 견줌
--  - 서버 함수(gdrive)만 부름 · 읽기만
create or replace function public.drive_inbox_next(p_limit int default 40)
returns table (id text, project_id uuid, name text, mime_type text, path text, url text, size bigint, modified_at timestamptz, first_seen_at timestamptz)
language sql stable set search_path = '' as $$
  select d.id, d.project_id, d.name, d.mime_type, d.path, d.url, d.size, d.modified_at, d.first_seen_at
    from public.drive_index d
   where d.first_seen_at >= now() - interval '3 days'
     and coalesce(d.mime_type, '') !~ '^(image|video)/|^application/vnd\.google-apps\.(folder|shortcut)$'
     and normalize(coalesce(d.path, ''), NFC) !~* '^\s*01\.\s*협의자료/01\.\s*수신|참고|레퍼런스|reference'
     and not exists (select 1 from public.mail_files m where m.source_file_id = d.id)
     -- 다른 프로젝트에 먼저 있던 파일(이름 · 크기 같음)의 사본은 이 프로젝트 수신 자료가 아님
     and not exists (select 1 from public.drive_index o where o.name in (d.name, normalize(d.name, NFC), normalize(d.name, NFD))
       and o.size is not distinct from d.size and o.project_id <> d.project_id and o.first_seen_at < d.first_seen_at)
   order by d.first_seen_at desc, d.id
   limit greatest(1, least(coalesce(p_limit, 40), 200))
$$;
revoke all on function public.drive_inbox_next(int) from public, anon, authenticated;
grant execute on function public.drive_inbox_next(int) to service_role;

notify pgrst, 'reload schema';
