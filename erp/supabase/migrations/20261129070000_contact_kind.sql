-- 연락처 구분 (2026-11-29 대표 '연락처를 마케터, 협력사, 회사운영 이런식으로 다양하게 구분해서 볼 수 있게')
-- 비어 있으면 화면이 직함 · 메모 · 거래처 구분으로 짐작해 보여 주고(lib/contactKinds.ts), 사람이 고르면 그 값이 우선.
alter table public.contacts add column if not exists kind text;
