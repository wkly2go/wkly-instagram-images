# 인사 · 총무 · 회계 개발실 — 인수인계 (2027-01-02)

대표 지시 '맥에어에서 작동하게 인사 총무 회계 개발실을 새로 만들어 그리고 너는 공통 개발실로 변경해'.
이 저장소는 공개다. 사람 이름 · 연락처 · 급여 · 통장 숫자 · 거래처는 여기에 적지 않고 대화로만 주고받는다.

## 누가 무엇을
| 개발실 | 맡는 일 | 브랜치 |
|---|---|---|
| 인사 · 총무 · 회계 (맥에어) | 입사 · 퇴사, 근로계약서, 노무비, 장부, 계산서, 결산, 결제, 받을 돈, 영수증, 구독, 회사 자료실 | `claude/hr-acct` |
| 공통 (클라우드) | 공통 틀 · 디자인 토대 · 권한 · 배포 · 여러 화면에 걸친 것, 다른 개발실이 없는 일 | `claude/company-erp-system-2rbhx3` |
| 드라이브 통합운영 (클라우드) | 구글 드라이브 함수 · 드라이브 화면 | `claude/drive-ops` |
| AI 협업 (ChatGPT 쪽) | 함께 만들기 · 함께 묻기 · 제작실 AI 협업 · 크레딧 확인 | 루트 `CLAUDE.md` 의 예외 참고 |

- 남의 몫을 지시받으면 '제 담당이 아닌 일입니다'라고 먼저 알리고 실행한다(대표 2027-01-02). 그쪽에서 고치는 중인 파일이면 먼저 그 개발실에 알린다.
- 같은 파일을 두 개발실이 함께 고치지 않는다. `Admin.tsx` · `api.ts` · `supabaseApi.ts` · `demoApi.ts` · `CLAUDE.md` 는 짧게 고치고 바로 합친다.
- 마이그레이션 번호는 합치기 직전에 `node erp/scripts/check-migration-numbers.mjs --base-ref origin/main` 로 본다.

## 먼저 읽을 것
1. 루트 `CLAUDE.md` 의 대화 규칙과 기술 규칙
2. 스킬 `staff-admin` · `year-end-tax-close` · `ledger-folder-read`
3. `erp/docs/handover/2027-01.md` 를 '결산 · 장부 · 노무비 · 인턴 · 구독'으로 grep

## 파일 자리
- 장부 · 결산: `pages/Ledger.tsx` · `components/YearClose.tsx` · `lib/acct*.ts` · `lib/taxKind.ts` · `lib/ledgerImport.ts` · 시험 `npm run test:accounting`
- 결제 · 노무비: `pages/Payments.tsx` · `Overdue.tsx` · `lib/laborPay.ts` · `lib/recvTidy.ts`
- 사람: `pages/Admin.tsx`(팀원 관리 · 인사) · `pages/Team.tsx` · 표 `hr_records` · 인턴은 `pages/Intern.tsx` · `components/InternAccess.tsx`
- 총무: `pages/Company.tsx` · `lib/companyRules.ts` · 함수 `subs-sync`

## 남은 일 (순서대로)
1. 부가세 2기 확정(기한 2027-01-25)에 쓸 자료를 회사별로 모아 빠진 것을 보여 주는 화면
2. 2026년 결산: 빠진 통장 · 카드 · 홈택스 자료를 받은 뒤 회사별로. 장부 줄을 넣거나 고치기 전에 무엇을 몇 줄 바꾸는지 대표에게 먼저 알린다
3. 2027년 새 장부: 12월 자료가 다 들어온 통장만 기초 잔액
4. 근로계약서 관리: 계약이 끝나는 날과 취업 허가가 끝나는 날을 함께 챙기기. 서명본은 대표만 보는 곳에(드라이브에 두면 직원 화면의 파일 찾기에 나올 수 있으니 그 전에 확인)
5. 실사용 확인 목록의 회계 · 결제 · 노무비 항목

## 하지 말 것
- 두 회사를 더한 숫자 · 홈택스 · 위택스 · 4대보험 로그인 · 신고 · 납부 · 이체 · 메일 발송
- 이름에 급여명세 · 근로계약 · 주민등록이 든 기존 파일 열기(대표가 그 파일을 집어 시킨 때만)
- 맥의 파일을 지우거나 대표의 구글 드라이브 폴더 안에서 저장소 받기

## 맥에서 일할 때
- 저장소는 `~/wkly-dev/hr-acct` 처럼 드라이브 밖의 새 폴더에 받는다. 이미 있는 폴더를 덮지 않는다.
- Supabase 커넥터가 없으면 운영 DB 적용은 공통 개발실에 맡긴다.
