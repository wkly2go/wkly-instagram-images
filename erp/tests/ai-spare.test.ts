// 예비 AI 변환기와 비서의 무료 답 규칙 (2026-12-30 · supabase/functions/_spare/spare.ts · agent-chat/saver.ts)
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { askSpare, fromChat, SPARE_NOTE, toChat, withPictures, withSpare } from '../supabase/functions/_spare/spare.ts'
import { claimsDone, LIGHT_BAN, LIGHT_SKIP, plain, readsOnly, SPARE_TOOLS, spareSystem } from '../supabase/functions/agent-chat/saver.ts'
import { onRequest } from '../functions/ai-spare.ts'

type Any = any
const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8')
const tool = (name: string) => ({ name, description: name, input_schema: { type: 'object', properties: {} } })
const chat = (message: Any, more: Any = {}) => ({ choices: [{ message, finish_reason: 'stop' }], usage: { prompt_tokens: 100, completion_tokens: 10, neurons: 1.2 }, ...more })
const db = (state: Any = { spare: true }, open: Any = { ticket: 'a'.repeat(48) }) => {
  const calls: [string, Any][] = []
  return { calls, rpc: async (name: string, args: Any) => { calls.push([name, args]); return { data: name === 'ai_budget_state' ? (typeof state === 'function' ? state() : state) : name === 'ai_spare_open' ? open : null, error: null } } }
}
const answer = (body: Any, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch

test('Claude 요청을 그대로 옮긴다: 규칙 · 도구 · 도구 결과 · 사진', () => {
  const c = toChat({
    system: [{ text: '규칙' }, { text: '지금' }], max_tokens: 50_000, tools: [{ type: 'web_search_20260209', name: 'web_search' }, tool('a'), tool('b')],
    messages: [
      { role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'QQ==' } }, { type: 'text', text: '이 사진 봐' }] },
      { role: 'assistant', content: [{ type: 'thinking', thinking: '생각', signature: 's' }, { type: 'text', text: '볼게요' }, { type: 'tool_use', id: 't1', name: 'a', input: { x: 1 } }] },
      { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't1', content: [{ type: 'text', text: '결과' }, { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'QQ==' } }] }] },
    ] as Any,
  }) as Any
  assert.deepEqual(c.messages.map((m: Any) => m.role), ['system', 'user', 'assistant', 'tool'])
  assert.equal(c.messages[0].content, '규칙\n\n지금')
  assert.equal(c.messages[1].content[0].image_url.url, 'data:image/png;base64,QQ==')
  assert.equal(c.messages[2].tool_calls[0].function.arguments, '{"x":1}')
  assert.ok(!JSON.stringify(c).includes('생각'))
  assert.match(c.messages[3].content, /결과\n\(PDF 파일은 지금 열 수 없습니다\)/)
  assert.deepEqual(c.tools.map((t: Any) => t.function.name), ['a', 'b'], '웹 검색은 빼고')
  assert.equal(c.tool_choice, 'auto')
  assert.ok(c.max_completion_tokens <= 12_000)
  assert.equal((toChat({ messages: [{ role: 'user', content: 'x' }], tools: [tool('a')] }) as Any).tool_choice, 'required', '도구 하나면 그 도구로 답')
})
test('답을 Claude 꼴로 돌려준다. 토큰은 0 (Claude 돈으로 세지 않음)', () => {
  const m = fromChat(chat({ content: '', tool_calls: [{ id: 'c1', function: { name: 'a', arguments: '{"n":2}' } }] })) as Any
  assert.equal(m.stop_reason, 'tool_use'); assert.deepEqual(m.content, [{ type: 'tool_use', id: 'c1', name: 'a', input: { n: 2 } }]); assert.equal(m.usage.input_tokens, 0)
  assert.equal((fromChat(chat({ content: '안녕하세요' })) as Any).stop_reason, 'end_turn')
  assert.deepEqual((fromChat(chat({ content: '```json\n{"title":"가"}\n```' }), 'save') as Any).content[0].input, { title: '가' })
  assert.deepEqual((fromChat(chat({ content: '', tool_calls: [{ id: 'c1', function: { name: 'a', arguments: '{망가진' } }] })) as Any).content, [], '망가진 도구 호출은 실행하지 않음')
  assert.throws(() => fromChat({}), /답을 주지 않았습니다/)
})
test('부르고 쓴 양을 적는다. 실패와 오늘 몫 끝도 적는다', async () => {
  const a = db()
  await askSpare(a, 'agent-chat', { messages: [{ role: 'user', content: 'x' }] }, answer(chat({ content: '네' })))
  assert.deepEqual(a.calls.map(c => c[0]), ['ai_spare_open', 'ai_spare_done'])
  assert.equal(a.calls[1][1].p_neurons, 1.2); assert.equal(a.calls[1][1].p_ok, true)
  const b = db()
  await assert.rejects(askSpare(b, 'agent-chat', { messages: [] }, answer({ error: 'you have used up your daily free allocation of 10,000 neurons' }, 502)), /오늘 무료 AI 몫/)
  assert.equal(b.calls[1][1].p_ok, false); assert.match(b.calls[1][1].p_note, /allocation/)
  const c = db({}, { say: '오늘 무료 AI 몫을 다 썼습니다.' })
  await assert.rejects(askSpare(c, 'agent-chat', { messages: [] }, answer({})), /오늘 무료 AI 몫/)
  assert.equal(c.calls.length, 1, '표가 없으면 부르지 않음')
})
test('한도 안이면 Claude, 한도에 닿았거나 부르다 막히면 무료 AI', async () => {
  const p = { model: 'm', max_tokens: 10, messages: [{ role: 'user', content: 'x' }] } as Any
  const real = (create: () => Promise<Any>) => ({ messages: { create, stream: () => ({ finalMessage: create }) } }) as Any
  const ok = async () => ({ id: 'claude' }), free = answer(chat({ content: '무료' }))
  assert.equal((await withSpare(db({ spare: false }), 's', real(ok), true, free).messages.create(p)).id, 'claude')
  assert.equal((await withSpare(db(), 's', real(ok), true, free).messages.stream(p).finalMessage()).id, 'spare')
  assert.equal((await withSpare(db(), 's', real(ok), false, free).messages.create(p)).id, 'claude', '사람이 누르지 않은 일은 잇지 않음')
  let n = 0
  const late = db(() => ({ spare: n++ > 0 }))
  assert.equal((await withSpare(late, 's', real(async () => { throw new Error('Your credit balance is too low') }), true, free).messages.create(p)).id, 'spare')
  assert.ok(late.calls.some(c => c[0] === 'ai_console_blocked'))
  let called = 0
  await assert.rejects(withSpare(db({ ok: false, spare: false, say: '한도입니다' }), 's', real(async () => { called++; return {} }), true, free).messages.create(p), /한도입니다/)
  assert.equal(called, 0, '한도 밖이고 무료 몫도 없으면 Claude 를 부르지 않는다')
  await assert.rejects(withSpare(db({ spare: false }), 's', real(async () => { throw new Error('overloaded') }), true, free).messages.create(p), /overloaded/)
})
test('비서의 무료 답: 돈 · 지우기 · 개인 메일 도구가 없고, 쓰는 것은 본인 할 일뿐', () => {
  for (const t of SPARE_TOOLS) { assert.ok(!LIGHT_BAN.has(t), t); assert.ok(readsOnly(t) || ['attendance', 'team_status', 'create_task'].includes(t), t) }
  for (const no of ['accounting', 'list_payments', 'list_subscriptions', 'personal_mail', 'read_mail', 'read_drive_file', 'read_calendar', 'list_approvals', 'board_edit', 'notify_person', 'gov_read']) assert.ok(!SPARE_TOOLS.has(no), no)
  const s = spareSystem({ agent: '비서', role: '개인 비서', owner: '홍길동', ownerId: 'u1', now: '오늘', where: '1:1', tools: true })
  assert.ok(s.includes(LIGHT_SKIP)); assert.ok(s.length < 1600, `짧아야 하루에 여러 번 답함: ${s.length}`)
  const src = read('../supabase/functions/agent-chat/index.ts')
  assert.match(src, /u\.name === 'create_task' && input\.assignee_id !== ctx\.requester\.id/)
  assert.match(src, /budget\.spare && !isGovExpert\(ctx\)/, '투자유치 AI 는 무료 AI 로 답하지 않음')
  assert.equal(plain('## 제목\n**굵게**\n* 하나\n- 둘\n\n***\n\n끝'), '■ 제목\n굵게\n· 하나\n· 둘\n\n끝')
  assert.match(SPARE_NOTE, /무료 AI/)
})
test('쓴 글이 있으면 고치다 막혀도 버리지 않는다', async () => {
  const { writeCards } = await import('../supabase/functions/trend-cards/write.ts')
  const { TOOL } = await import('../supabase/functions/trend-cards/rules.ts')
  const card = { title: '가', lines: '나' }, input = { cover: { ...card, sub: '다' }, pages: Array(6).fill(card), insight: { sub: '가', lines: '나' }, caption: '' }
  let n = 0
  const client = { messages: { create: async () => { if (n++) throw new Error('막힘'); return { stop_reason: 'tool_use', content: [{ type: 'tool_use', name: TOOL.name, input }], usage: {} } } } } as Any
  const got = await writeCards(client, '원고', async () => undefined, async () => '')
  assert.equal(n, 2); assert.ok(got?.cards && got.issues.length)
  await assert.rejects(writeCards({ messages: { create: async () => { throw new Error('막힘') } } } as Any, '원고', async () => undefined, async () => ''), /막힘/)
})
test('비서는 도구를 쓰던 중이면 무료 AI 로 넘기지 않는다', () => assert.match(read('../supabase/functions/agent-chat/index.ts'), /step === 0 && now\.spare && !isGovExpert/))
test('하지 않은 일을 했다고 말하는 답을 알아본다', () => {
  for (const t of ['할 일을 등록했습니다.', '김대리님께 전달했습니다', '일정을 잡았습니다.', '타일 샘플 받기를 넣었습니다', '저장되었습니다']) assert.ok(claimsDone(t), t)
  for (const t of [LIGHT_SKIP, '확인하지 못했습니다.', '오늘 할 일은 두 가지입니다.', '메일 초안입니다.', '한강 쇼룸은 진행 중입니다.']) assert.ok(!claimsDone(t), t)
})
test('사진 주소는 서버가 받아 넣고, 못 받거나 너무 크면 글로 알린다', async () => {
  const img = (url: string) => ({ type: 'image', source: { type: 'url', url } })
  const go = (async (u: string) => u.includes('big') ? new Response(new Uint8Array(2_000_000), { headers: { 'content-type': 'image/jpeg' } }) : u.includes('html') ? new Response('x', { headers: { 'content-type': 'text/html' } }) : new Response(new Uint8Array([1, 2, 3]), { headers: { 'content-type': 'image/png' } })) as Any
  const p = await withPictures({ messages: [{ role: 'user', content: [img('https://a/1.png'), img('https://a/big.jpg'), img('https://a/html'), img('http://a/1.png'), { type: 'text', text: '가' }] }] as Any }, go)
  assert.deepEqual((p.messages[0].content as Any[]).map(b => b.source?.data ?? b.text), ['AQID', '(이 사진은 열지 못했습니다)', '(이 사진은 열지 못했습니다)', '(이 사진은 열지 못했습니다)', '가'])
})
test('Cloudflare 쪽: 표가 없거나 틀리면 부르지 않는다', async () => {
  const old = globalThis.fetch
  let ran = 0, model: Any = null
  const env = { AI: { run: async (m: string, i: Any) => { ran++; return { m, keys: Object.keys(i) } } } }
  const req = (h: Record<string, string>, body = '{"messages":[{"role":"user","content":"x"}],"model":"@cf/other","stream":true}', method = 'POST') => new Request('https://x/ai-spare', { method, headers: h, ...(method === 'POST' ? { body } : {}) })
  globalThis.fetch = (async () => new Response(JSON.stringify(model))) as Any
  try {
    assert.equal((await onRequest({ request: req({}, '', 'GET'), env })).status, 405)
    assert.equal((await onRequest({ request: req({}), env })).status, 401)
    assert.equal((await onRequest({ request: req({ 'x-spare-ticket': '0'.repeat(48) }), env })).status, 401)
    assert.equal(ran, 0)
    model = '@cf/google/gemma-4-26b-a4b-it'
    const r = await (await onRequest({ request: req({ 'x-spare-ticket': '0'.repeat(48) }), env })).json() as Any
    assert.deepEqual(r, { m: '@cf/google/gemma-4-26b-a4b-it', keys: ['messages'] }, '모델은 DB 가 정한 것, 다른 칸은 버림')
    assert.equal((await onRequest({ request: req({ 'x-spare-ticket': '0'.repeat(48) }), env: {} })).status, 503)
  } finally { globalThis.fetch = old }
  assert.match(read('../wrangler.toml'), /binding = "AI"/); assert.match(read('../public/_routes.json'), /"\/ai-spare"/)
})
