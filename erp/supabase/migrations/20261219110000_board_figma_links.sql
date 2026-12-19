-- 2026-12-19 화이트보드 ↔ 피그마 페이지 연결 (대표 '피그마 페이지 바로 연결할 수 있도록 만들고 연동 되도록')
-- 보드마다 이어 둔 피그마 페이지 목록(주소 · 페이지 · 프레임 · 마지막으로 맞춘 시각). 그림(scene)과 따로 두어 그림 저장과 부딪히지 않게 함.
-- 권한은 표 정책 그대로(활성 팀원 읽기 · 고치기). 피그마는 읽기만 — 맞추는 방향은 피그마 → 보드.
alter table public.project_boards add column if not exists figma_links jsonb not null default '[]'::jsonb;
comment on column public.project_boards.figma_links is '이어 둔 피그마 페이지 (화면 lib/figmaLink.ts · 피그마 → 보드 한 방향)';
