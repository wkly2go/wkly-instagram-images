-- 현장 발주 리스트 (2026-12-03 대표 '견적서를 저장하면 표로 자동 저장되도록' · '현장 발주리스트로 만들어')
--  견적서(엑셀 · PDF)를 올리면 품목 줄을 읽어 여기에 쌓는다. 견적 금액은 견적서 그대로, 실행 단가 · 원가 출처 · 발주처 · 근거 · 발주 여부는 화면에서 채움.
--  견적서를 목록에서 빼면 그 견적서에서 온 줄도 같이 지워짐 (doc_id on delete cascade). 직접 추가한 줄은 doc_id 없음.
create table if not exists public.project_order_lines (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.projects(id) on delete cascade,
  doc_id uuid references public.project_docs(id) on delete cascade,
  sort int not null default 0,
  section text,
  code text,
  item text not null check (char_length(item) between 1 and 300),
  spec text,
  unit text,
  qty numeric(14,3),
  est_price numeric(14,0),
  est_amount numeric(14,0),
  cost_price numeric(14,0),
  cost_source text,
  vendor_name text,
  note text,
  ordered_at timestamptz,
  created_by uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists project_order_lines_project on public.project_order_lines (project_id, created_at, sort);
create index if not exists project_order_lines_doc on public.project_order_lines (doc_id);
alter table public.project_order_lines enable row level security;
revoke all on public.project_order_lines from anon;
grant select, insert, update, delete on public.project_order_lines to authenticated;
create policy project_order_lines_read on public.project_order_lines for select to authenticated using ((select public.is_active_member()));
create policy project_order_lines_add on public.project_order_lines for insert to authenticated with check ((select public.is_active_member()));
create policy project_order_lines_edit on public.project_order_lines for update to authenticated using ((select public.is_active_member())) with check ((select public.is_active_member()));
create policy project_order_lines_remove on public.project_order_lines for delete to authenticated using ((select public.is_active_member()));
