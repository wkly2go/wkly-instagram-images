// 메일 쓰기 규칙 (2026-12-31 · src/lib/mailRules.ts) — 이름과 주소는 모두 지어낸 것
import assert from 'node:assert/strict'
import test from 'node:test'
import { registerHooks } from 'node:module'
import * as r from '../src/lib/mailRules.ts'

const me = { name: '한가람', title: '팀장' }
const draft = (p: Partial<r.MailDraft> = {}): r.MailDraft => ({ project_id: 'p1', client_id: null, company: 'TW', to_addrs: ['a@brand.example'], cc_addrs: [], bcc_addrs: [], subject: '[TW2601-01 시험] 안내', body: '본문입니다', sign: '', files: [], reply_mail: null, ...p })
const file = (p: Partial<r.MailFile> = {}): r.MailFile => ({ src: 'drive', id: 'f1', name: '견적서.pdf', size: 1000, mime: 'application/pdf', modified_at: '2026-12-31T00:00:00Z', ...p })
const c = { prefix: '[TW2601-01 시험] ', greeting: '안녕하세요.' }

test('붙여 넣은 주소를 이름과 함께 읽고, 못 읽은 것은 남긴다', () => {
  assert.deepEqual(r.parseAddrs('김하늘 <Haneul@Brand.example>, "박, 바다" <bada@brand.example>; c@x.co.kr\nmailto:d@x.example'), {
    list: [{ addr: 'haneul@brand.example', name: '김하늘' }, { addr: 'bada@brand.example', name: '박, 바다' }, { addr: 'c@x.co.kr', name: null }, { addr: 'd@x.example', name: null }], bad: [],
  })
  assert.deepEqual(r.parseAddrs('a@x.example b@x.example').list.map(x => x.addr), ['a@x.example', 'b@x.example'])
  assert.deepEqual(r.parseAddrs('김하늘, a@x, a..b@x.example, a@x.example, A@x.example'), { list: [{ addr: 'a@x.example', name: null }], bad: ['김하늘', 'a@x', 'a..b@x.example'] })
  // 꺾쇠 없이 적은 것도 주소가 하나면 읽음 · 둘이 섞여 헷갈리면 남김
  for (const [t, name] of [['김하늘 a@x.example', '김하늘'], ['이메일: a@x.example', null], ['김하늘(a@x.example)', '김하늘'], ['담당: 김하늘 과장 a@x.example.', '김하늘 과장'], ['E-mail : A@x.example', null], ['a@x.example (김하늘)', '김하늘']] as const) assert.deepEqual(r.parseAddrs(t), { list: [{ addr: 'a@x.example', name }], bad: [] }, t)
  assert.deepEqual(r.parseAddrs('김하늘 a@x.example b@x.example').list, []); assert.deepEqual(r.parseAddrs('김하늘 a@x').bad, ['김하늘 a@x'])
  assert.deepEqual(r.uniqueAddrs(['a@x.example'], ['a@x.example', 'b@x.example'], ['b@x.example', 'c@x.example']), [['a@x.example'], ['b@x.example'], ['c@x.example']])
})

test('제목 앞 표시는 한 번만 · 프로젝트를 바꾸면 따라 바뀌고 답장은 그대로', () => {
  assert.equal(r.withPrefix('[A 가] ', '안내'), '[A 가] 안내')
  assert.equal(r.withPrefix('[A 가] ', 'Re: [A 가] 안내'), 'Re: [A 가] 안내')
  assert.equal(r.withPrefix('', '안내'), '안내')
  assert.equal(r.swapPrefix('[A 가] 안내', '[A 가] ', '[B 나] '), '[B 나] 안내')
  assert.equal(r.swapPrefix('[A 가] 안내', '[A 가] ', ''), '안내')
  assert.equal(r.replySubject('안내'), 'Re: 안내')
  assert.equal(r.replySubject('RE: 안내'), 'RE: 안내')
  assert.equal(r.replySubject(null), 'Re: (제목 없음)')
})

test('회사: RS 는 더위클리 이름으로', () => {
  assert.equal(r.mailCompanyOf({ code: 'AR2601-01', division: null }), 'AR')
  assert.equal(r.mailCompanyOf({ code: 'RS2601-01', division: null }), 'TW')
  assert.equal(r.fromName('AR', me), '아트리어디자인스튜디오 한가람')
  assert.equal(r.defaultSign('TW', me), `한가람 팀장\n더위클리\n${r.MAIL_FROM}`)
})

test('글 틀: 받는 이름과 앞 표시를 채우고, 모르는 칸은 남겨 보내기 전에 막는다', () => {
  const ctx = { company: 'TW' as const, me, who: '김하늘 님', brand: '물결', prefix: '[A 가] ' }
  const e = r.fillStarter('견적서', ctx)
  assert.equal(e.subject, '[A 가] 견적서 보내드립니다')
  assert.match(e.body, /^안녕하세요, 김하늘님\.\n더위클리 한가람입니다\.\n\n견적서를/)
  assert.ok(e.body.startsWith(r.greet(ctx)))
  assert.deepEqual(r.fillStarter(null, { ...ctx, who: null, prefix: '' }), { subject: '', body: '안녕하세요.\n더위클리 한가람입니다.\n\n' })
  const t = r.fillTemplate({ subject: '{{브랜드}} 안내', body: '{{ 담당자 }}님 {{보내는사람}} {{날짜}}' }, ctx)
  assert.deepEqual(t, { subject: '[A 가] 물결 안내', body: '김하늘님 한가람 {{날짜}}' })
  assert.match(r.mailProblem(draft(t), c)!, /\{\{날짜\}\}/)
  assert.equal(r.starterOfFile('물결_제안서_2차.pdf'.normalize('NFD')), '제안서')
  assert.equal(r.starterOfFile('도면.pdf', '견적서'), '견적서')
  assert.equal(r.starterOfFile('도면.pdf'), '자료')
})

test('보내기 전에 막을 것', () => {
  assert.equal(r.mailProblem(draft(), c), null)
  assert.match(r.mailProblem(draft(), { ...c, typing: '김하늘' })!, /김하늘/)
  assert.match(r.mailProblem(draft({ to_addrs: [] }), c)!, /받는 사람/)
  assert.match(r.mailProblem(draft({ subject: '[TW2601-01 시험]' }), c)!, /제목/)
  assert.match(r.mailProblem(draft({ body: '안녕하세요. \n' }), c)!, /본문/)
  assert.match(r.mailProblem(draft({ cc_addrs: Array.from({ length: 20 }, (_, i) => `u${i}@x.example`) }), c)!, /20명/)
  assert.match(r.mailProblem(draft({ body: '아래 자료를 보내 주세요.\n\n- ' }), c)!, /줄표/); assert.equal(r.mailProblem(draft({ body: '- 도면\n- 사진\n--\n끝' }), c), null)
  assert.match(r.mailProblem(draft({ body: '번호 900101-1234567' }), c)!, /주민/)
  assert.match(r.mailProblem(draft({ files: [file({ name: '신분증 010203-3123456.pdf' })] }), c)!, /주민/)
  assert.equal(r.mailProblem(draft({ body: '전화 010-1234-5678 · 사업자 123-45-67890 · 계좌 9901013123456' }), c), null)
  assert.match(r.mailProblem(draft({ files: [file({ size: r.MAX_BYTES }), file({ id: 'f2', size: 1 })] }), c)!, /18MB/)
})

test('붙인다고 쓰고 첨부가 없으면 알림: 제목 · 본문 · 답장 모두 · 부탁하는 말은 아님', () => {
  const miss = (p: Partial<r.MailDraft>) => r.missingFile(draft(p), '[TW2601-01 시험] ')
  assert.equal(miss({ subject: '[TW2601-01 시험] 견적서 보내드립니다' }), true)
  for (const body of ['견적서를 첨부드립니다.', '수정본 첨부합니다', '첨부 파일을 확인해 주세요.', '도면을 첨부하였습니다. 봐 주세요.', '요청하신 자료를 보내드립니다.', '첨부한 시안을 봐 주세요']) { assert.equal(miss({ body }), true, body); assert.equal(miss({ body, subject: 'Re: 안내', reply_mail: 'm' }), true, body); assert.equal(miss({ body, files: [file()] }), false) }
  for (const body of ['사업자등록증을 첨부해 주세요.', '회신하실 때 첨부 부탁드립니다.', '도면을 첨부하여 보내 주시면 됩니다.', '보내 주신 첨부 파일 잘 받았습니다.', '일정을 알려 주세요.', '감사합니다.\n> 견적서를 첨부드립니다.']) assert.equal(miss({ body }), false, body)
  assert.equal(miss({ subject: 'Re: 견적서 보내드립니다', reply_mail: 'm', body: '확인했습니다.' }), false); assert.equal(miss({ subject: '견적서 요청드립니다' }), false)
})

test('회사를 바꾸면 고친 글의 소개 줄과 서명의 회사 이름도 바뀌고, 남은 다른 이름은 알림', () => {
  const [AR, TW] = [r.MAIL_NAMES.AR, r.MAIL_NAMES.TW]
  assert.deepEqual(r.swapCompany({ body: `안녕하세요, 하늘 과장님.\n${TW} 한가람입니다.\n\n${TW} 매거진에 실린 글입니다만\n고친 글`, sign: `한가람 팀장\n${TW}\n${TW} 기획팀` }, 'TW', 'AR'),
    { body: `안녕하세요, 하늘 과장님.\n${AR} 한가람입니다.\n\n${TW} 매거진에 실린 글입니다만\n고친 글`, sign: `한가람 팀장\n${AR}\n${AR} 기획팀` })
  assert.equal(r.otherCompany(draft({ company: 'AR', body: `${TW} 매거진` })), TW); assert.equal(r.otherCompany(draft({ company: 'TW', sign: AR })), AR); assert.equal(r.otherCompany(draft({ company: 'AR', body: `${TW}컴퍼니`, sign: AR })), null)
})

test('회사 바꾸기는 내 소개 줄만 · 거래처만 고른 메일의 회사', () => {
  const { AR, TW } = r.MAIL_NAMES
  const both = `이번 건은 ${AR}가 시공하고 ${TW}가 홍보하는 협업입니다.`
  assert.equal(r.swapCompany({ body: both, sign: '' }, 'AR', 'TW', '한가람').body, both)
  assert.equal(r.swapCompany({ body: `${AR} 한가람 팀장입니다.`, sign: '' }, 'AR', 'TW', '한가람').body, `${TW} 한가람 팀장입니다.`)
  assert.equal(r.swapCompany({ body: `${AR} 공동 작업입니다.`, sign: '' }, 'AR', 'TW', '한가람').body, `${AR} 공동 작업입니다.`)
  const p = (code: string, created_at: string, client_id = 'c') => ({ code, created_at, client_id, division: null }) as never
  assert.equal(r.mailCompanyOfClient({ id: 'c', companies: null }, [p('TW2601-01', '2026-01-01'), p('AR2612-01', '2026-12-01')]), 'AR')
  assert.equal(r.mailCompanyOfClient({ id: 'c', companies: ['TW'] }, [p('AR2612-01', '2026-12-01')]), 'TW')
  assert.equal(r.mailCompanyOfClient({ id: 'c', companies: null }, [p('TW2612-01', '2026-12-01', 'x')]), 'AR')
  assert.equal(r.mailCompanyOfClient(null, []), 'TW')
})

test('주민등록번호: 법인등록번호 · 사진 이름의 시각은 지나감', () => {
  for (const x of ['법인등록번호: 110111-1234567', '110111-7654321', '법인번호 131411-1234567', '계좌 110-123-456789']) assert.equal(r.hasRrn(x), false, x)
  for (const x of ['900101-1234567', '법인등록번호 110111-1234567 대표 900101-1234567', '110111-1234567 900101-2234567', '9001011234567']) assert.equal(r.hasRrn(x), true, x)
  const c = { prefix: '', greeting: '' }
  assert.equal(r.mailProblem(draft({ files: [file({ name: '1801154321098.jpg' })] }), c), null)
})

test('첨부: 주의 열쇠 · 구글 문서는 PDF 이름으로', () => {
  assert.deepEqual(r.seenKeys([{ id: 'a', warns: ['지난 차수', '대표 확인 전'] }, { id: 'b', warns: null }]), ['a|지난 차수', 'a|대표 확인 전'])
  assert.equal(r.sentName(file({ name: '공정표', mime: 'application/vnd.google-apps.spreadsheet' })), '공정표.pdf')
  assert.equal(r.canAttach('application/vnd.google-apps.folder'), false)
  assert.equal(r.canAttach('application/vnd.google-apps.document'), true)
  assert.equal(r.canAttach(null), true)
})

test('상태: 5분 넘게 보내는 중이면 확인 필요', () => {
  const now = Date.parse('2026-12-31T03:00:00Z')
  assert.equal(r.mailState({ status: '보내는 중', asked_at: '2026-12-31T02:58:00Z' }, now), '보내는 중')
  assert.equal(r.mailState({ status: '보내는 중', asked_at: '2026-12-31T02:54:00Z' }, now), '확인 필요')
  assert.equal(r.mailState({ status: '보냄', asked_at: '2026-12-31T01:00:00Z' }, now), '보냄')
  assert.equal(r.hhmm('2026-12-31T03:30:00Z'), '12:30')
})

test('대화마다 가장 최근 한 통 · 답장 받을 주소에서 우리 주소는 뺀다', () => {
  const m = (thread_id: string, sent_at: string) => ({ thread_id, sent_at })
  assert.deepEqual(r.latestThreads([m('a', '2026-12-03'), m('b', '2026-12-02'), m('a', '2026-12-01')]), [m('a', '2026-12-03'), m('b', '2026-12-02')])
  assert.deepEqual(r.latestThreads([m('a', '2026-12-01'), m('b', '2026-12-02'), m('a', '2026-12-03')]), [m('a', '2026-12-03'), m('b', '2026-12-02')])
  assert.deepEqual(r.replyGuess({ from_addr: 'kim@brand.example', to_addr: r.MAIL_FROM }), ['kim@brand.example'])
  assert.deepEqual(r.replyGuess({ from_addr: r.MAIL_FROM, to_addr: `김 <kim@brand.example>, ${r.MAIL_FROM}`, labels: ['SENT'] }), ['kim@brand.example'])
})

// 보낸 결과를 짐작하지 않는지 (src/lib/mailApi.ts) — 가짜 서버로만
registerHooks({ resolve: (s, c, next) => next(s.startsWith('./') && !/\.\w+$/.test(s) ? `${s}.ts` : s, c) })
const { createSupabaseMailApi } = await import('../src/lib/mailApi.ts')
type Said = { data?: unknown; http?: number; body?: unknown; drop?: boolean }
/** hold = 저장 번호 올리기를 서버가 거절(그사이 보내기가 시작됨) */
const server = (said: Said, status: string | null, hold = false) => {
  const calls: unknown[] = [], saves: unknown[] = []
  const api = createSupabaseMailApi({
    functions: { invoke: async (_: string, o: { body: unknown }) => {
      calls.push(o.body)
      if (said.drop) throw new Error('끊김')
      return said.http ? { data: null, error: { context: new Response(JSON.stringify(said.body), { status: said.http }) } } : { data: said.data, error: null }
    } },
    rpc: async (_: string, a: unknown) => { saves.push(a); return hold ? { data: null, error: { message: '이미 보냈거나 보내는 중인 메일이라 고칠 수 없습니다.' } } : { data: { id: 'x', rev: 4 }, error: null } },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => (status ? { data: { status, rev: 3, error: null }, error: null } : { data: null, error: { message: '끊김' } }) }) }) }),
  } as never)
  return { api, calls, saves }
}
test('보낸 결과: 답이 끊기면 보관함 상태로, 그것도 모르면 확인 필요 (다시 부르지 않음)', async () => {
  const send = async (said: Said, status: string | null) => {
    const { api, calls } = server(said, status)
    const got = await api.sendMail('x', 3, ['f|지난 차수'])
    assert.deepEqual(calls, [{ action: 'send', id: 'x', rev: 3, seen: ['f|지난 차수'], from: r.MAIL_FROM }])
    return got.status
  }
  assert.equal(await send({ data: { status: '보냄' } }, '보냄'), 'sent')
  assert.equal(await send({ data: { status: '확인 필요', error: '모름' } }, '확인 필요'), 'unknown')
  assert.equal(await send({ data: { status: '보내지 못함', error: '거절' } }, '보내지 못함'), 'rejected')
  assert.equal(await send({ drop: true }, '보냄'), 'sent')
  assert.equal(await send({ drop: true }, '보내는 중'), 'unknown')
  assert.equal(await send({ drop: true }, '작성 중'), 'rejected')
  assert.equal(await send({ drop: true }, null), 'unknown')
  assert.equal(await send({ http: 500, body: { error: '오류' } }, '보내는 중'), 'unknown')
  // 다른 창에서 이미 보낸 메일을 다시 누름 → '다시 보내기'가 아니라 보냄
  assert.equal(await send({ http: 409, body: { error: '이미 보냈거나 보내는 중인 메일입니다.' } }, '보냄'), 'sent')
  assert.equal(await send({ http: 409, body: { error: '이미 보냈거나 보내는 중인 메일입니다.' } }, '보내는 중'), 'unknown')
  assert.equal(await send({ http: 409, body: { error: '첨부 파일을 다시 확인해 주세요.' } }, '작성 중'), 'rejected')
})
test('답이 끊겼는데 아직 작성 중이면 저장 번호를 올려 늦은 보내기를 막은 뒤에만 보내지 않았다고 함', async () => {
  for (const said of [{ drop: true }, { http: 500, body: { error: '메일 작업을 하지 못했습니다.' } }] as Said[]) {
    const ok = server(said, '작성 중'), got = await ok.api.sendMail('x', 3, [])
    assert.deepEqual([got.status, got.rev, ok.saves], ['rejected', 4, [{ p_id: 'x', p_rev: 3, p: {} }]])
    assert.equal((await server(said, '작성 중', true).api.sendMail('x', 3, [])).status, 'unknown') // 못 막았으면 모름
  }
  // 함수가 분명히 거절한 것 · 이미 끝난 것은 번호를 건드리지 않음
  for (const [said, st] of [[{ http: 409, body: { error: '방금 같은 메일을 보냈습니다.' } }, '작성 중'], [{ drop: true }, '보내지 못함'], [{ drop: true }, '보냄']] as [Said, string][]) { const s = server(said, st); await s.api.sendMail('x', 3, []); assert.equal(s.saves.length, 0) }
  // '보냈는지 확인'도 같음
  const c = server({ data: { status: '작성 중' } }, '작성 중'); assert.deepEqual([(await c.api.checkSentMail('x')).status, c.saves.length], ['rejected', 1])
})
test('함수가 말한 까닭은 5xx 여도 그대로 · 영어 오류는 우리말로', async () => {
  const said = async (s: Said, status: string | null) => (await server(s, status).api.sendMail('x', 1, [])).error
  assert.equal(await said({ http: 409, body: { error: '방금 같은 메일을 보냈습니다.' } }, '작성 중'), '방금 같은 메일을 보냈습니다.')
  assert.equal(await said({ http: 500, body: { error: '메일 작업을 하지 못했습니다.' } }, '작성 중'), '메일 작업을 하지 못했습니다.')
  assert.match((await said({ http: 401, body: { code: 401, message: 'Invalid JWT' } }, '작성 중'))!, /서버에 닿지 못해/)
  await assert.rejects(server({ http: 502, body: { error: '지메일을 읽지 못했습니다. 잠시 뒤 다시 눌러 주세요.' } }, null).api.mailReplyTo('m'), /지메일을 읽지 못했습니다/)
})
