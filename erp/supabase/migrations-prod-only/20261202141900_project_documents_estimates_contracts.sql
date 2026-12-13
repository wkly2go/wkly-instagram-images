create table public.project_documents (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  client_id uuid references public.clients(id) on delete set null,
  kind text not null check (kind in ('견적서','계약서')),
  title text not null check (char_length(btrim(title)) between 1 and 200),
  version text check (version is null or char_length(version) <= 40),
  doc_date date not null default ((now() at time zone 'Asia/Seoul')::date),
  amount_supply bigint check (amount_supply is null or amount_supply >= 0),
  status text not null default '초안' check (status in ('초안','제출','협의중','확정','폐기')),
  url text not null check (url ~ '^https://(drive|docs)\.google\.com/[^\s<>"]+$' and length(url) <= 1100),
  drive_id text check (drive_id is null or drive_id ~ '^[A-Za-z0-9_-]{10,200}$'),
  note text check (note is null or char_length(note) <= 1000),
  is_latest boolean not null default true,
  created_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
comment on table public.project_documents is '견적 · 계약 보관함: 프로젝트별 견적서 · 계약서 (드라이브 링크, 금액은 공급가액 · VAT 별도). 이전 차수는 is_latest=false 로 남김. 2026-12-02 대표 지시';
create index project_documents_project_idx on public.project_documents (project_id, kind, doc_date desc);
create index project_documents_client_idx on public.project_documents (client_id);
alter table public.project_documents enable row level security;
create policy project_documents_select on public.project_documents for select to authenticated using ((select public.is_active_member()));
create policy project_documents_insert on public.project_documents for insert to authenticated with check ((select public.is_active_member()));
create policy project_documents_update on public.project_documents for update to authenticated using ((select public.is_active_member())) with check ((select public.is_active_member()));
create policy project_documents_delete on public.project_documents for delete to authenticated using ((select public.is_admin()));;

