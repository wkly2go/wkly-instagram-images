import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

// 검색 노출 AI (API 에이전트 SEO · 2026-11-27): 하루 한 번 재고 적기만 한다. 홈페이지 · 광고 · 게시물은 못 건드린다
const sql = readFileSync(new URL('../supabase/migrations/20261127173000_seo_agent.sql', import.meta.url), 'utf8')

test('두 함수 모두 열쇠를 확인하고 서버만 부를 수 있다', () => {
  for (const sig of ['agent_seo_context(text)', 'agent_seo_save(text, jsonb)']) {
    assert.ok(sql.includes(`revoke all on function public.${sig} from public, anon, authenticated`), sig)
    assert.ok(sql.includes(`grant execute on function public.${sig} to service_role`), sig)
  }
  assert.equal(sql.match(/public\.agent_token_check\(p_token, 'task'\)/g)?.length, 2)
})

test('적는 곳은 측정 표 · 일지 · 알림뿐 (만들기 · 고치기 대상 표가 없다)', () => {
  const targets = [...sql.matchAll(/insert into (public\.[a-z_]+)/g)].map(m => m[1])
  assert.deepEqual([...new Set(targets)].sort(), ['public.agent_reports', 'public.api_agents', 'public.seo_checks'])
  assert.doesNotMatch(sql, /marketing_campaigns|growth_items|web_inquiries/)
})

test('상태 · 종류 · 개수를 서버가 다시 확인하고, 나빠졌을 때만 제목이 고정된 알림', () => {
  assert.match(sql, /in \('양호', '주의', '미흡', '미측정'\) then i->>'status' else '미측정'/)
  assert.match(sql, /i->>'kind' in \('SEO', 'AEO', 'GEO'\)/)
  assert.match(sql, /jsonb_array_length\(v_items\) > 80/)
  assert.match(sql, /'검색 노출 · 나빠진 항목이 있습니다'/)
  assert.match(sql, /interval '20 hours'/)
})

test('없어진 보고 체계를 가리키는 예전 지시는 넘기지 않고, 하루 한 번만 돈다', () => {
  assert.match(sql, /d\.created_at >= '2026-11-22'/)
  assert.match(sql, /array\['06:17'\]/)
})

test('Console 등록 함수: 예약 열쇠로만 · 빈 에이전트만 · 이름만 정한다', () => {
  const fn = readFileSync(new URL('../supabase/functions/api-agents-provision/index.ts', import.meta.url), 'utf8')
  assert.match(fn, /req\.headers\.get\('x-sync-key'\) !== want/)
  assert.match(fn, /filter\(x => !x\.console_agent_id\)/)
  assert.doesNotMatch(fn, /instructions|sessions\.create|\.delete\(/)
})

// 자동 점검 (2026-12-05 대표 '미측정 미흡 항목 자동으로 점검하고 개선 · 신규 아이템 매일'): 서버가 홈페이지를 직접 읽어 기술 항목을 잰다
const auto = readFileSync(new URL('../supabase/migrations/20261205100000_seo_auto_check.sql', import.meta.url), 'utf8')

test('자동 점검: 안쪽 함수는 아무도 못 부르고, 화면 단추는 관리자만 · 로그인 없이는 못 부른다', () => {
  assert.match(auto, /revoke all on function private\.seo_page_facts\(text\), private\.seo_ai_crawl\(text\), private\.seo_auto_check\(\)[^;]+from public, anon, authenticated/)
  assert.match(auto, /if not public\.is_admin\(\) then raise exception/)
  assert.match(auto, /revoke all on function public\.seo_auto_check_now\(\) from public, anon/)
})

test('자동 점검: 읽는 곳은 우리 두 홈페이지뿐 · 적는 곳은 측정 표와 게시물 기록뿐 · 미측정으로 적지 않는다', () => {
  const hosts = [...auto.matchAll(/https:\/\/([a-z.\\]+)/g)].map(m => m[1].replaceAll('\\', ''))
  assert.deepEqual([...new Set(hosts)].sort(), ['arteriors.co.kr', 'www.thewklyn.com'])
  const fn = auto.slice(auto.indexOf('function private.seo_auto_check()'), auto.indexOf('-- 한 줄 적기'))
  assert.doesNotMatch(fn, /'미측정'/)
  assert.doesNotMatch(fn, /insert into public\.(?!seo_checks)/)
  assert.match(auto, /'자동 점검 \(서버\)'/)
})

test('자동 점검: AI 는 서버가 잰 줄을 덮어쓰지 못하고, 서버 점검이 먼저 돌아도 지난 질문 목록을 받는다', () => {
  assert.match(auto, /where public\.seo_checks\.source is distinct from '자동 점검 \(서버\)'/)
  assert.match(auto, /distinct on \(kind, item\) \* from public\.seo_checks where checked_on >= v_today - 7 and source is distinct from '자동 점검 \(서버\)'/)
  assert.match(auto, /'worse_items'/)
})

test('자동 점검: 매일 06:07 KST 한 번 · 정각을 피하고 DB 가 바쁘면 건너뜀', () => {
  assert.match(auto, /cron\.schedule\('seo_auto_check', '7 21 \* \* \*'/)
  assert.match(auto, /private\.db_calm\(\)/)
})
