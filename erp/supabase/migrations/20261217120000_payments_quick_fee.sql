-- 퀵비는 운영비 (2026-12-17 대표 지시 '퀵비는 운영비 항목에 포함시켜')
--  매입(지급) 결제의 업체 이름 · 공사구분에 '퀵'이 들어가거나(퀵실버 같은 상표 제외) 항목이 퀵비 · 퀵서비스 · 퀵배송 · 퀵 착불 · '… 퀵' 이면
--  공사구분을 '운영비'로 저장 (노무비로 적은 것은 그대로) → 업체별 결제 표의 운영비 묶음 · 결제 대장 · 장부가 같은 공사구분을 봄.
--  화면 규칙은 src/lib/vendorList.ts isQuickFee · QUICK_TITLE (같은 글 — tests/vendor-list.test.ts 가 확인).
--  넣을 때와 업체 이름 · 항목 · 공사구분 · 구분을 고칠 때만 · 화면 · 비서 · 엑셀 어느 길이든 같음.
--  이미 있던 퀵 결제 · 업체 기억(payee_book) · 실행 예산 줄의 공사구분도 운영비로 바꿈. DROP 없음.

create or replace function private.is_quick_fee(p_payee text, p_title text, p_category text)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(p_category, '') ~ '퀵'
      or (coalesce(p_payee, '') ~ '퀵' and coalesce(p_payee, '') !~ '퀵실버')
      or btrim(coalesce(p_title, '')) ~ '퀵\s*(?:비용?|서비스|배송|배달|발송|운송|착불|요금|기사|화물)|(?:오토바이|오토|다마스|라보|지하철|도보|번개|총알)\s*퀵|퀵$'
$$;

create or replace function private.payments_quick_fee() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.direction = '지급' and coalesce(new.category, '') not in ('운영비', '노무비')
     and private.is_quick_fee(new.payee, new.title, new.category) then
    new.category := '운영비';
  end if;
  return new;
end $$;

-- payments_fill_from_book(업체 기억으로 빈 칸 채우기) 다음에 돌도록 이름이 그 뒤 (같은 때의 트리거는 이름 순)
create or replace trigger payments_quick_fee
  before insert or update of payee, title, category, direction on public.payments
  for each row execute function private.payments_quick_fee();

update public.payments set category = '운영비'
 where direction = '지급' and coalesce(category, '') not in ('운영비', '노무비')
   and private.is_quick_fee(payee, title, category);

update public.payee_book set category = '운영비', updated_at = now()
 where coalesce(category, '') not in ('운영비', '노무비')
   and private.is_quick_fee(payee, null, category);

update public.project_budget_lines set category = '운영비'
 where coalesce(category, '') not in ('운영비', '노무비')
   and private.is_quick_fee(payee, item, category);
