import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  SHARE_TOKEN_RE, SHARE_TRIM_SQL, buildShareSnapshot, demoShares, latestResponse, newShareToken, respondProblem, shareGroups, sharePath, shareProblems, shareState, shareTokenHash, shareTrim, snapshotLeaks,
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
  assert.deepEqual(Object.keys(s.totals).sort(), ['supply', 'total', 'vat'])
  const json = JSON.stringify(s)
  for (const word of ['cost', 'vendor', 'margin', 'profit', 'overhead', 'note', 'source', '비밀목공', '내부 메모', '31000', '387500', '212500', '0.35'])
    assert.ok(!json.includes(word), `사본에 '${word}' 가 들어감`)
  assert.deepEqual(snapshotLeaks(s), [])
  // DB 제약(estimate_shares_snapshot_safe)이 보는 것과 같은 꼴: "…cost…": 같은 열쇠 이름이 없어야 함
  assert.doesNotMatch(json, /"[a-z_]*(cost|vendor|margin|profit)[a-z_]*"\s*:/)
})

test('금액 · 수량은 숫자로, 합계는 저장된 공급가액 · 부가세 · 합계만', () => {
  const s = buildShareSnapshot(src())
  assert.equal(s.lines[0].section, '목공 · 가벽')
  assert.equal(s.lines[0].qty, 12.5)
  assert.equal(s.lines[0].price, 48_000)
  assert.deepEqual(s.totals, { supply: 1_100_000, vat: 110_000, total: 1_210_000 })
  assert.equal(s.revision, 2)
})

test('합계에 새로 계산한 줄(제경비)을 만들지 않는다 — 절사 · 대행 수수료로 공급가액이 품목 합계보다 작아도 저장된 값 그대로', () => {
  // 품목 합계 960,000 · 절사 뒤 공급가액 950,000 → 예전에는 '제경비 −10,000' 줄이 생겼다
  const cut = buildShareSnapshot(src({ totals: { direct: '960000', overhead: '0', profit: '0', fee: '0', subtotal: '960000', adjustment: '-10000', supply: '950000', vat: '95000', total: '1045000' } as ShareSource['totals'] }))
  assert.deepEqual(cut.totals, { supply: 950_000, vat: 95_000, total: 1_045_000 })
  // 대행 수수료가 든 견적도 이름을 지어 붙이지 않는다
  const fee = buildShareSnapshot(src({ totals: { direct: '960000', overhead: '0', profit: '0', fee: '96000', subtotal: '1056000', adjustment: '0', supply: '1056000', vat: '105600', total: '1161600' } as ShareSource['totals'] }))
  assert.deepEqual(fee.totals, { supply: 1_056_000, vat: 105_600, total: 1_161_600 })
  for (const s of [cut, fee]) {
    assert.ok(Object.values(s.totals).every(n => n >= 0))
    assert.ok(!JSON.stringify(s).includes('extra') && !JSON.stringify(s).includes('items'))
  }
  // 예전 모양(items · extra)이 붙은 사본은 저장 전에 걸린다
  assert.deepEqual(snapshotLeaks({ ...cut, totals: { ...cut.totals, items: 1, extra: -1 } }), ['totals.items', 'totals.extra'])
  // 고객 화면도 '제경비' · '품목 합계' 줄을 그리지 않는다
  const page = readFileSync(new URL('../src/pages/EstimateSharePage.tsx', import.meta.url), 'utf8')
  assert.ok(!page.includes('제경비') && !page.includes('totals.extra') && !page.includes('totals.items'))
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

test('다듬기 규칙은 화면과 서버가 같다 — 빈 글자뿐인 이름 · 남길 말은 빈 글', () => {
  const blank = ' \t\n\r\f\v\u00a0\u3000'
  assert.equal(shareTrim(blank), '')
  assert.equal(shareTrim(`${blank}홍 길동${blank}`), '홍 길동', '가운데 빈칸은 그대로')
  assert.ok(respondProblem('확인', blank, ''), '빈 글자뿐인 이름은 받지 않음')
  assert.ok(respondProblem('수정 요청', '홍길동', '\n\u3000\n'), '빈 글자뿐인 수정 요청은 받지 않음')
  assert.equal(respondProblem('확인', '홍길동', '\n \n'), null)
  // 길이는 다듬은 뒤 · 코드 포인트로(서버 char_length 와 같게)
  assert.equal(respondProblem('확인', `  ${'가'.repeat(40)}\n`, `\n${'나'.repeat(500)}  `), null)
  assert.equal(respondProblem('확인', '😀'.repeat(40), ''), null)
  assert.ok(respondProblem('확인', '😀'.repeat(41), ''))
  // 서버 함수가 같은 글자 목록으로 btrim 한다 (이름 · 남길 말 둘 다) · 빈 남길 말은 null 로
  const sql = readFileSync(new URL('../supabase/migrations/20261222130000_estimate_shares.sql', import.meta.url), 'utf8')
  assert.ok(sql.includes(`v_name text := btrim(coalesce(p_name, ''), ${SHARE_TRIM_SQL});`))
  assert.ok(sql.includes(`v_note text := btrim(coalesce(p_note, ''), ${SHARE_TRIM_SQL});`))
  assert.match(sql, /responder_note = nullif\(v_note, ''\)/)
  // 목록의 글자 하나하나가 화면 규칙과 같은지: SQL 글의 \u000B 등을 풀어 견줌
  const set = JSON.parse(`"${SHARE_TRIM_SQL.slice(2, -1).replace(/\\f/g, '\\u000C')}"`) as string
  assert.equal(shareTrim(set), '')
  assert.equal([...set].sort().join(''), [...blank].sort().join(''))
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
  assert.equal(await demoShares.respond(st, token, '확인', '\u3000\n', '', t0), false, '빈 글자뿐인 이름')
  assert.equal(await demoShares.respond(st, token, '수정 요청', '홍길동', ' \n\u00a0', t0), false, '빈 글자뿐인 수정 요청')
  assert.equal(await demoShares.respond(st, token, '확인', '홍길동', '', new Date('2027-01-06T00:00:00Z')), false)
  assert.equal(await demoShares.respond(st, token, '수정 요청', '\u3000홍길동\n', '\n도장 색 변경 ', t0), true)
  assert.equal(demoShares.list(st, ['e1'])[0].responder_name, '홍길동')
  assert.equal(demoShares.list(st, ['e1'])[0].responder_note, '도장 색 변경')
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
  for (const fn of ['estimate_share_view(text)', 'estimate_share_respond(text, text, text, text)']) {
    assert.ok(sql.includes(`grant execute on function public.${fn} to anon, authenticated`), fn)
    assert.ok(sql.indexOf(`revoke all on function public.${fn} from public, anon, authenticated`) >= 0, `${fn} 권한을 먼저 뗌`)
    assert.ok(sql.indexOf(`revoke all on function public.${fn} from public`) < sql.indexOf(`grant execute on function public.${fn}`), `${fn} 떼기가 주기보다 먼저`)
  }
  assert.equal(sql.match(/security definer set search_path = ''/g)?.length, 2)
  assert.ok(!/\bexecute\s+(format|')/i.test(sql), '동적 SQL 없음')
  assert.ok(!/is_active_member\(\)(?!\))/.test(sql.replace(/\(select public\.is_active_member\(\)\)/g, '')), '정책은 (select public.is_active_member()) 꼴')
  assert.ok(!/perform public\.notify/.test(sql), '알림 없음')
})

test('마이그레이션: 끈 링크는 다시 켤 수 없고, 답은 update 한 문장으로 한 번만', () => {
  const sql = readFileSync(new URL('../supabase/migrations/20261222130000_estimate_shares.sql', import.meta.url), 'utf8')
  // 팀원이 고칠 수 있는 칸은 revoked_at 하나 · 아직 안 끈 줄만 · 고친 뒤에는 반드시 차 있어야 함(null 로 되돌리기 거절)
  const policy = sql.match(/create policy estimate_shares_update[^;]*;/)?.[0] ?? ''
  assert.match(policy, /for update to authenticated/)
  assert.match(policy, /using \(\(select public\.is_active_member\(\)\) and revoked_at is null\)/)
  assert.match(policy, /with check \(\(select public\.is_active_member\(\)\) and revoked_at is not null\)/)
  assert.deepEqual(sql.match(/grant update[^;]*;/g), ['grant update (revoked_at) on table public.estimate_shares to authenticated;'])
  assert.deepEqual(sql.match(/grant insert[^;]*;/g), ['grant insert (estimate_id, token_hash, snapshot) on table public.estimate_shares to authenticated;'])
  assert.ok(!/grant[^;]*\bdelete\b[^;]*to authenticated/.test(sql) && !/for delete/.test(sql), '지우기 없음')
  // 답하기: 읽고 나서 쓰지 않는다 — select 없이 update 하나, 조건에 살아 있음 · 아직 답 없음이 함께
  const fn = sql.slice(sql.indexOf('function public.estimate_share_respond'), sql.indexOf('end $$;'))
  assert.equal(fn.match(/\bupdate public\.estimate_shares\b/g)?.length, 1)
  assert.ok(!/\bselect\b/i.test(fn), '함수 안에 먼저 읽는 select 없음')
  assert.match(fn, /where token_hash = encode\(sha256\(convert_to\(p_token, 'UTF8'\)\), 'hex'\)\s+and revoked_at is null and expires_at > now\(\) and responded_at is null and estimate_id is not null;/)
  assert.match(fn, /char_length\(v_name\) > 40 or char_length\(v_note\) > 500 then return false/)
  // 보기: 없음 · 만료 · 끔 · 견적이 지워짐은 모두 줄이 안 잡혀 같은 null · 답한 사람 이름 · 남긴 말은 돌려주지 않음
  const view = sql.slice(sql.indexOf('function public.estimate_share_view'), sql.indexOf('-- 답 남기기'))
  assert.match(view, /s\.revoked_at is null and s\.expires_at > now\(\) and s\.estimate_id is not null/)
  assert.ok(!/responder_(name|note)/.test(view))
})

test('화면: 견적을 바꾸면 링크 칸을 새로 그리고, 고객이 적은 긴 글 · 긴 제목이 칸 안에서 접힌다', () => {
  const design = readFileSync(new URL('../src/pages/Design.tsx', import.meta.url), 'utf8')
  assert.match(design, /<EstimateSharePanel key=\{est\.id\} /)
  const panel = readFileSync(new URL('../src/components/EstimateSharePanel.css', import.meta.url), 'utf8')
  assert.match(panel, /\.est-share-list li > \* \{[^}]*min-width: 0;/)
  const page = readFileSync(new URL('../src/pages/EstimateSharePage.css', import.meta.url), 'utf8')
  for (const sel of ['.esp-head', '.esp-msg'])
    assert.ok(new RegExp(`\\${sel} \\{[^}]*grid-template-columns: minmax\\(0, 1fr\\);`).test(page), sel)
  for (const css of [panel, page]) assert.ok(!/overflow-wrap:\s*anywhere|word-break:\s*break-(all|word)/.test(css))
})
