-- 효과 버전과 PDF 를 한 카드로 (2026-12-27 대표 '인트라넷에 효과있는 버전을 넣고 다운은 pdf버전을 다운한다 … 공유하기로 클라이언트 보낼때는 효과 버전으로')
--  - 효과 버전 줄이 내려받기에 쓸 PDF 줄을 가리킨다. PDF 가 지워지면 비고, 효과 버전이 지워지면 PDF 는 다시 제 카드로 보인다
--  - 공유 링크를 여는 함수는 그 자료와 짝 PDF 하나만 돌려준다. 짝이 관리자 전용이면 주지 않는다
alter table public.company_docs add column if not exists pdf_doc_id uuid references public.company_docs (id) on delete set null;
create index if not exists company_docs_pdf_doc_idx on public.company_docs (pdf_doc_id) where pdf_doc_id is not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'company_docs_pdf_pair_check') then
    alter table public.company_docs add constraint company_docs_pdf_pair_check check (pdf_doc_id is null or (pdf_doc_id <> id and file_name ~* '\.web\.zip$'));
  end if;
end $$;

-- 이미 있는 자료: '이름, 효과' ↔ '이름' 으로 짝을 짓고, 한 카드가 됐으니 제목의 ', 효과'를 뗀다 (맥에서 올린 이름은 한글이 풀어쓴 꼴이라 normalize)
update public.company_docs w set pdf_doc_id = p.id, title = replace(normalize(w.title, NFC), ', 효과)', ')')
  from public.company_docs p
 where w.pdf_doc_id is null and w.file_name ~* '\.web\.zip$' and normalize(w.title, NFC) like '%, 효과)' and p.file_name ~* '\.pdf$'
   and normalize(p.title, NFC) = replace(normalize(w.title, NFC), ', 효과)', ')') and p.company = w.company and not p.admin_only and not w.admin_only;

create or replace function public.company_doc_share_open(p_token text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb;
begin
  if p_token is null or p_token !~ '^[0-9a-f]{64}$' then return null; end if;
  update public.company_doc_shares s set views = s.views + 1, last_viewed_at = now()
    from public.company_docs d left join public.company_docs p on p.id = d.pdf_doc_id and not p.admin_only
   where s.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and s.revoked_at is null and s.expires_at > now() and d.id = s.doc_id and not d.admin_only
  returning jsonb_build_object('title', d.title, 'company', d.company, 'file_name', d.file_name, 'file_size', d.file_size,
    'mime', d.mime, 'file_path', d.file_path, 'expires_at', s.expires_at,
    'download_name', coalesce(p.file_name, d.file_name), 'download_path', coalesce(p.file_path, d.file_path)) into r;
  return r;
end $$;
revoke all on function public.company_doc_share_open(text) from public, anon, authenticated;
grant execute on function public.company_doc_share_open(text) to service_role;
