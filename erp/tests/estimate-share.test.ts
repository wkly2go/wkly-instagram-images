import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  SHARE_TOKEN_RE, buildShareSnapshot, demoShares, latestResponse, newShareToken, respondProblem, shareGroups, sharePath, shareProblems, shareState, shareTokenHash, snapshotLeaks,
  type EstimateShare, type ShareSource,
} from '../src/lib/estimateShare.ts'

// 화면이 실수로 내부 칸이 붙은 줄을 넘겨도(원가 · 업체 · 이익 · 메모) 사본에는 들어가지 않아야 한다
const dirtyLine = (x: Record<string, unknown>) => ({
  section: null, trade_code: 'T03', item: '가벽 설치', spec: 'H2400 석고 2겹', unit: 'm2', qty: 12.5, unit_price: 48_000, amount: 600_000,
  cost_price: 31_000, cost_amount: 387_500, vendor_name: '비밀목공', vendor_id: 'v-1', margin: 212_500, margin_rate: 0.35, profit: 212_500, note: '내부 메모: 업체와 단가 재협의', source: 'manual', price_source: 'p-9', id: 'l-1', estimate_id: 'e-1', ...x,
})
const src = (x: Partial<ShareSource> = {}): ShareSource => ({
  title: '시험 현장 견적', revision: 2, tradeNames: { T03: '목공 · 가벽', T06: '도장' },
  lines: [dirtyLine({}), dirtyLine({ trade_code: 'T06', item: '수성 페인트', spec: '백색 무광', unit: 'm2', qty: 40, unit_price: 9_000, amount: 360_000 })] as ShareSource['lines'],
  totals: { direct: '960000', overhead: '48000', profit: '96000', fee: '0', subtotal: '1104000', adjustment: '-4000', supply: '1100000', vat: '110000', total: '1210000' } as ShareSource['totals'],
  ...x,
})

test('사본에는 고객용 칸만 — 원가 · 업체 · 이익 · 내부 메모는 어떤 모양으로도 들어가지 않는다', () => {
  const s = buildShareSnapshot(src())
  assert.deepEqual(Object.keys(s).sort(), ['lines', 'revision', 'title', 'totals', 'v'])
  for (const l of s.lines) assert.deepEqual(Object.keys(l).sort(), ['amount', 'item', 'price', 'qty', 'section', 'spec', 'unit'])
  assert.deepEqual(Object.keys(s.totals).sort(), ['extra', 'items', 'supply', 'total', 'vat'])
  const json = JSON.stringify(s)
  for (const word of ['cost', 'vendor', 'margin', 'profit', 'overhead', 'note', 'source', '비밀목공', '내부 메모', '31000', '387500', '212500', '0.35'])
    assert.ok(!json.includes(word), `사본에 '${word}' 가 들어감`)
  assert.deepEqual(snapshotLeaks(s), [])
  // DB 제약(estimate_shares_snapshot_safe)이 보는 것과 같은 꼴: "…cost…": 같은 열쇠 이름이 없어야 함
  assert.doesNotMatch(json, /"[a-z_]*(cost|vendor|margin|profit)[a-z_]*"\s*:/)
})

test('금액 · 수량은 숫자로, 합계는 공급가액 = 품목 합계 + 제경비', () => {
  const s = buildShareSnapshot(src())
  assert.equal(s.lines[0].section, '목공 · 가벽')
  assert.equal(s.lines[0].qty, 12.5)
  assert.equal(s.lines[0].price, 48_000)
  assert.deepEqual(s.totals, { items: 960_000, extra: 140_000, supply: 1_100_000, vat: 110_000, total: 1_210_000 })
  assert.equal(s.totals.items + s.totals.extra, s.totals.supply)
  assert.equal(s.revision, 2)
})

test('구분이 있으면 구분 이름, 글은 길이를 자르고 줄 바꿈을 편다', () => {
  const s = buildShareSnapshot(src({ lines: [dirtyLine({ section: '렌탈', item: `긴 품목\n${'가'.repeat(400)}` })] as ShareSource['lines'] }))
  assert.equal(s.lines[0].section, '렌탈')
  assert.equal(s.lines[0].item.length, 200)
  assert.ok(!s.lines[0].item.includes('\n'))
  assert.deepEqual(shareGroups(buildShareSnapshot(src()).lines).map(g => [g.name, g.rows.length, g.sum]), [['목공 · 가벽', 1, 600_000], ['도장', 1, 360_000]])
})

test('허락하지 않은 칸이 붙은 사본은 찾아낸다', () => {
  const s = buildShareSnapshot(src()) as unknown as Record<string, unknown> & { lines: Record<string, unknown>[]; totals: Record<string, unknown> }
  s.lines[1].cost_price = 1
  s.totals.profit = 2
  s.memo = 'x'
  assert.deepEqual(snapshotLeaks(s), ['memo', 'lines[1].cost_price', 'totals.profit'])
  assert.ok(snapshotLeaks(null).length > 0)
  assert.ok(snapshotLeaks({ v: 1, title: '', revision: 1, lines: 'x', totals: {} }).length > 0)
})

test('단가 없는 줄 · 빈 견적 · 합계 0 이면 링크를 만들 수 없다', () => {
  assert.deepEqual(shareProblems(src()), [])
  assert.equal(shareProblems(src({ lines: [] })).length, 1)
  assert.match(shareProblems(src({ lines: [dirtyLine({ unit_price: null, amount: null })] as ShareSource['lines'] }))[0], /단가가 없는 항목이 1개/)
  assert.match(shareProblems(src({ totals: { supply: 0, vat: 0, total: 0 } }))[0], /합계/)
})

test('토큰은 32바이트 무작위 · DB 에는 sha256 만', async () => {
  const a = newShareToken(), b = newShareToken()
  assert.match(a, SHARE_TOKEN_RE)
  assert.notEqual(a, b)
  assert.equal(sharePath(a), `/e/${a}`)
  assert.equal(await shareTokenHash('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})

test('상태: 답 > 취소 > 만료 > 대기 · 견적의 가장 새 답', () => {
  const now = new Date('2026-12-22T00:00:00Z')
  const row = (x: Partial<EstimateShare>): EstimateShare => ({ id: 'a', estimate_id: 'e1', expires_at: '2027-01-05T00:00:00Z', revoked_at: null, created_by: null, created_at: '2026-12-22T00:00:00Z', responded_at: null, response: null, responder_name: null, responder_note: null, ...x })
  assert.equal(shareState(row({}), now), '대기')
  assert.equal(shareState(row({ expires_at: '2026-12-21T00:00:00Z' }), now), '만료')
  assert.equal(shareState(row({ revoked_at: '2026-12-21T00:00:00Z' }), now), '취소')
  assert.equal(shareState(row({ response: '확인', revoked_at: '2026-12-23T00:00:00Z' }), now), '확인')
  const list = [row({ id: '1', response: '수정 요청', responded_at: '2026-12-20T01:00:00Z' }), row({ id: '2', response: '확인', responded_at: '2026-12-21T01:00:00Z' }), row({ id: '3', estimate_id: 'e2', response: '확인', responded_at: '2026-12-22T01:00:00Z' }), row({ id: '4' })]
  assert.equal(latestResponse(list, 'e1')?.id, '2')
  assert.equal(latestResponse(list, 'e9'), null)
})

test('답 보내기 규칙: 이름 필수 · 길이 · 수정 요청은 내용 필수', () => {
  assert.equal(respondProblem('확인', '홍길동', ''), null)
  assert.ok(respondProblem('승인', '홍길동', ''))
  assert.ok(respondProblem('확인', '  ', ''))
  assert.ok(respondProblem('확인', '가'.repeat(41), ''))
  assert.ok(respondProblem('확인', '홍길동', '가'.repeat(501)))
  assert.ok(respondProblem('수정 요청', '홍길동', ' '))
  assert.equal(respondProblem('수정 요청', '홍길동', '도장 색을 바꿔 주세요'), null)
})

test('체험 보관: 없음 · 만료 · 취소는 모두 같은 null, 답은 한 번만', async () => {
  const mem = new Map<string, string>()
  const st = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) }
  const t0 = new Date('2026-12-22T00:00:00Z')
  const snap = buildShareSnapshot(src())
  const { share, token } = await demoShares.create(st, 'e1', snap, 'me', t0)
  assert.ok(!('token_hash' in share) && !('snapshot' in share))
  assert.ok(!mem.get('wkly-demo-estimate-shares')!.includes(token), '보관함에 토큰 원문을 두지 않음')
  assert.equal(share.expires_at, '2027-01-05T00:00:00.000Z')
  assert.deepEqual((await demoShares.view(st, token, t0))?.snapshot, snap)
  assert.equal(await demoShares.view(st, newShareToken(), t0), null)
  assert.equal(await demoShares.view(st, 'x', t0), null)
  assert.equal(await demoShares.view(st, token, new Date('2027-01-05T00:00:00Z')), null)
  assert.equal(await demoShares.respond(st, token, '확인', '', '', t0), false)
  assert.equal(await demoShares.respond(st, token, '확인', '홍길동', '', new Date('2027-01-06T00:00:00Z')), false)
  assert.equal(await demoShares.respond(st, token, '수정 요청', '홍길동', '도장 색 변경', t0), true)
  assert.equal(await demoShares.respond(st, token, '확인', '홍길동', '', t0), false, '두 번째 답은 받지 않음')
  assert.equal(demoShares.list(st, ['e1'])[0].response, '수정 요청')
  assert.equal((await demoShares.view(st, token, t0))?.response, '수정 요청')
  demoShares.revoke(st, share.id, t0)
  assert.equal(await demoShares.view(st, token, t0), null)
  const other = await demoShares.create(st, 'e1', snap, 'me', t0)
  demoShares.revoke(st, other.share.id, t0)
  assert.equal(await demoShares.respond(st, other.token, '확인', '홍길동', '', t0), false)
  await assert.rejects(() => demoShares.create(st, 'e1', { ...snap, cost: 1 } as never, 'me', t0))
})

test('마이그레이션: RLS · anon 은 표를 못 봄 · 함수 둘만 anon 에게 · 토큰 원문을 두지 않음', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261222130000_estimate_shares.sql', import.meta.url), 'utf8')
  assert.match(sql, /alter table public\.estimate_shares enable row level security/)
  assert.match(sql, /revoke all on table public\.estimate_shares from anon/)
  assert.ok(!/grant[^;]*on table public\.estimate_shares[^;]*to[^;]*anon/.test(sql))
  assert.ok(!/\btoken text\b/.test(sql), '토큰 원문 칸이 없어야 함')
  assert.match(sql, /token_hash text not null unique/)
  for (const fn of ['estimate_share_view(text)', 'estimate_share_respond(text, text, text, text)'])
    assert.ok(sql.includes(`grant execute on function public.${fn} to anon, authenticated`), fn)
  assert.equal(sql.match(/security definer set search_path = ''/g)?.length, 2)
  assert.ok(!/\bexecute\s+(format|')/i.test(sql), '동적 SQL 없음')
  assert.ok(!/is_active_member\(\)(?!\))/.test(sql.replace(/\(select public\.is_active_member\(\)\)/g, '')), '정책은 (select public.is_active_member()) 꼴')
  assert.ok(!/perform public\.notify/.test(sql), '알림 없음')
})
