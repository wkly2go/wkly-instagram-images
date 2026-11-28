-- Our own Instagram / YouTube posts for the in-app phone screen (2026-11-28 대표 '우리 계정으로 바로 연결' · '외부 링크로 연결 절대 하지 마').
-- The screen shows them one by one inside the intranet; nothing links out. Applied to production the same night
-- (the function body there is the source of truth: private.media_ours_tick — Instagram Graph me/media with the vault token,
-- YouTube uploads playlist with the vault key; rows get source '우리 계정'). No DROP / DELETE.
alter table public.media_popular add column if not exists media_url text;
alter table public.media_popular add column if not exists thumb_url text;
alter table public.media_popular add column if not exists media_kind text;
-- function private.media_ours_tick() and cron 'media_ours' (37 */3 * * *) were created directly on production; see CLAUDE.md.
-- same night: every slide of a photo post (children) is kept so the screen can show them without Instagram's player
alter table public.media_popular add column if not exists media_set jsonb;
