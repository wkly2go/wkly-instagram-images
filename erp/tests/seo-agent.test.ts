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

// 자동 개선 (2026-12-05 대표 지시 '자동 개선 버튼 만들어'): 개선안 보고만 남기고 측정표는 안 건드림
const improveSql = readFileSync(new URL('../supabase/migrations/20261205110000_seo_improve_mode.sql', import.meta.url), 'utf8')
test('자동 개선 회차는 개선안 보고만 저장하고 측정표 · 알림 전에 끝난다', () => {
  const branch = improveSql.slice(improveSql.indexOf("if p->>'mode' = 'improve'"), improveSql.indexOf('end if;\n  if jsonb_typeof'))
  assert.ok(branch.includes("'검색 노출 개선안 · '"))
  assert.ok(!branch.includes('seo_checks') && !branch.includes('notify'))
  assert.ok(branch.indexOf('return') > 0)
  assert.ok(improveSql.includes('revoke all on function public.agent_seo_save(text, jsonb) from public, anon, authenticated'))
})

test('자동 개선 지시문은 2,000자 안에 미흡 항목을 담고 넘치면 나머지 수를 적는다', async () => {
  const { autoImproveNote } = await import('../src/lib/seoInstructions.ts')
  const one = autoImproveNote([{ kind: 'SEO', item: '[SEO] H1', status: '주의', note: '개선: 홈 H1 0개' }])
  assert.ok(one.startsWith('[자동 개선]') && one.includes('"mode":"improve"') && one.includes('[SEO] H1'))
  const many = autoImproveNote(Array.from({ length: 60 }, (_, i) => ({ kind: 'AEO' as const, item: `Q${i} 질문 `.repeat(5), status: '미흡', note: '개선: '.repeat(30) })))
  assert.ok(many.length <= 2000 && /외 \d+개/.test(many))
})

test('관리자 수동 실행은 이번 회차 지시(note)를 받는다', () => {
  const fn = readFileSync(new URL('../supabase/functions/api-agents/index.ts', import.meta.url), 'utf8')
  const run = fn.slice(fn.indexOf("if (action === 'run')"))
  assert.ok(run.includes("String(body.note ?? '').slice(0, 2000)") && run.includes('runNote.set(id, note)'))
})
