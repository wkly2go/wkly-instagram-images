# 마이그레이션 기록 대조표 (운영 ↔ 저장소)

2026-12-13 기준, 운영 DB의 적용 기록 307건과 저장소 `migrations/` 파일을 이름·번호로 맞대 본 결과입니다. 원본 표는 `MIGRATION_LEDGER.csv`(열: 운영_버전, 운영_이름, 저장소_파일, 관계)입니다.

| 관계 | 건수 | 뜻 |
|---|---:|---|
| 같음 | 227 | 운영 기록과 저장소 파일이 1:1로 맞음 |
| 나눠 적용(번호 같음) | 15 | 저장소 파일 1개를 운영에서 a/b/c로 나눠 적용 (예: 0010a~c ↔ 0010_direct_messages.sql) |
| 비슷함(확인 필요) | 21 | 이름이 조금 달라 사람이 확인해야 함 |
| 운영에만 있음 | 44 | 저장소에 파일이 없던 것 → 41건은 `migrations-prod-only/`에 원문 보관, 3건은 그 폴더 README 참고 |
| 저장소에만 있음 | 116 | 운영 기록이 없음 |

## "저장소에만 있음" 116건 해석

표본 확인 결과 두 종류가 섞여 있습니다.

1. **기록 없이 적용된 것**: 테이블은 운영에 있음 (예: hr_records, notes, subscriptions, kakao_messages, tax_invoices, sales_execution_packages)
2. **적용되지 않았거나 이름이 바뀐 것**: 운영에 대상이 없음 (예: sales_dispatch_queue, growth_workspace)

이 116건은 파일마다 대상 객체가 운영에 있는지 확인한 뒤, 1번은 운영 기록에 "적용됨"으로 표시하고 2번은 폐기 또는 보류로 정리하는 것이 다음 단계입니다. 운영 기록을 고치는 일이라 확인을 받은 뒤 진행합니다.

## AI 협업 (2027-01-02)

운영에만 있던 파일을 저장소에 옮겼습니다. 모두 이미 적용된 것이라 다시 실행하지 않습니다.

| 파일 | 저장소의 판 |
|---|---|
| `20270101020628_wkly_editor_metering_and_rates.sql` | 실제 잔액과 지난 자료 고치기를 뺀 판 |
| `20270101021033_wkly_studio_verified_review.sql` | 원문 그대로 |
| `20270101022917_wkly_admin_verified_credit_reading.sql` | 실제 잔액을 뺀 판 |
| `20270101040707_wkly_include_team_and_free_llama_in_admin_usage.sql` | 원문 그대로 |
| `20270101060000_ai_team.sql` | 전부터 있음. **다시 실행 금지** — 유료 AI의 시작이 열립니다 |
| `20270101132538_ai_team_free_only.sql` | 원문 그대로 |
| `20270101174728_shared_approved_credit_gate.sql` | 원문 그대로 |

번호순으로 적용하면 함수가 운영과 같아지는지는 `tests/ai-collab-rebuild.test.mjs`가 봅니다. 새로 만든 DB에는 잔액 확인이 없어 협업이 모두 멈춰 있습니다.

## 하지 않은 것

- 저장소 파일 이름 일괄 변경(227건): 문서·CLAUDE.md 참조가 깨지고 다른 작업과 충돌해 하지 않았습니다.
- 운영 스키마·기록 변경: 없음.
