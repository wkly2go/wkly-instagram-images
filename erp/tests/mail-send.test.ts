// 인트라넷 메일 보내기 함수 (2026-12-31) — 구글은 모두 가짜. 이 시험에서 진짜 메일이 나갈 길은 없다.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { addressesIn, base64Lines, buildMail, encodedWords, fileName, htmlBody, replySubject, senderName, type MailInput } from '../supabase/functions/mail-send/mime.ts'
import { handle, MAX_BYTES, type Deps, type OutRow } from '../supabase/functions/mail-send/send.ts'

const ID = '11111111-2222-4333-8444-555555555555', ME = 'aaaaaaaa-0000-4000-8000-000000000001', BOSS = 'aaaaaaaa-0000-4000-8000-000000000002', DOC = 'bbbbbbbb-0000-4000-8000-000000000001'
const FROM = 'office@example.com', DRIVE_ID = 'drivefile_000001', NOW = Date.parse('2026-12-31T03:00:00Z')

// ---------------------------------------------------------------- 메일을 실제로 푸는 작은 해석기 (만드는 코드와 따로)
interface Part { raw: string; headers: [string, string][]; body: Buffer; parts: Part[] }
const flat = (parts: Uint8Array[]) => Buffer.concat(parts.map(p => Buffer.from(p)))
const h = (p: Part, n: string) => p.headers.find(x => x[0].toLowerCase() === n.toLowerCase())?.[1] ?? null
const words = (v: string) => v.replace(/(=\?UTF-8\?B\?[^?]*\?=)\s+(?==\?UTF-8\?B\?)/g, '$1').replace(/=\?UTF-8\?B\?([^?]*)\?=/g, (_, x) => Buffer.from(x, 'base64').toString('utf8'))
/** RFC 2231: name*0*= · name*1*= 를 이어서 */
function param(v: string, name: string): string | null {
  const bits = [...v.matchAll(new RegExp(`;\\s*${name}(?:\\*(\\d+))?(\\*)?=("(?:[^"])*"|[^;\\s]+)`, 'g'))].sort((a, b) => Number(a[1] ?? 0) - Number(b[1] ?? 0))
  if (!bits.length) return null
  const s = bits.map(b => b[3].replace(/^"|"$/g, '')).join('')
  return bits[0][2] ? decodeURIComponent(s.replace(/^UTF-8''/, '')) : words(s)
}
function parse(b: Buffer): Part {
  const cut = b.indexOf('\r\n\r\n'), raw = b.subarray(0, cut).toString('latin1'), body = b.subarray(cut + 4)
  const headers = raw.replace(/\r\n[ \t]/g, ' ').split('\r\n').map(l => { const i = l.indexOf(':'); return [l.slice(0, i), l.slice(i + 1).trim()] as [string, string] })
  const p: Part = { raw, headers, body, parts: [] }, edge = param(h(p, 'content-type') ?? '', 'boundary')
  if (!edge) return p
  const mark = Buffer.from('--' + edge)
  for (let at = body.indexOf(mark); at >= 0;) {
    const start = at + mark.length
    if (body.subarray(start, start + 2).toString() === '--') break
    const next = body.indexOf(Buffer.concat([Buffer.from('\r\n'), mark]), start)
    assert.ok(next > 0, '닫는 경계가 있어야 함')
    p.parts.push(parse(body.subarray(start + 2, next)))
    at = next + 2
  }
  return p
}
const decoded = (p: Part) => { assert.equal(h(p, 'content-transfer-encoding'), 'base64'); return Buffer.from(p.body.toString('latin1'), 'base64') }

const mail = (o: Partial<MailInput> = {}): MailInput => ({ id: ID, from: FROM, name: '더위클리 홍길동', to: ['kim@brand.example'], cc: [], bcc: [], subject: '[가나브랜드] 견적서 보내드립니다', body: '안녕하세요.\n확인 부탁드립니다.', sign: '홍길동\n더위클리', at: NOW, files: [], reply: null, ...o })
const made = (o: Partial<MailInput> = {}) => parse(flat(buildMail(mail(o))))

test('Korean subject, sender name and both bodies come back exactly', () => {
  const subject = '[가나브랜드 여름 팝업] 견적서와 일정표를 함께 보내 드립니다 — 확인 부탁드립니다 🙂 끝', m = made({ subject, cc: ['a@x.example', 'b@x.example'], bcc: ['hidden@x.example'] })
  assert.equal(words(h(m, 'subject')!), subject)
  assert.equal(words(h(m, 'from')!), `더위클리 홍길동 <${FROM}>`)
  assert.deepEqual([h(m, 'to'), h(m, 'cc'), h(m, 'bcc'), h(m, 'x-wkly-mail')], ['kim@brand.example', 'a@x.example, b@x.example', 'hidden@x.example', ID])
  assert.equal(Date.parse(h(m, 'date')!), NOW)
  assert.match(h(m, 'message-id')!, /^<[^<>\s]+@example\.com>$/)
  assert.equal(h(m, 'in-reply-to'), null)
  for (const l of m.raw.split('\r\n')) assert.ok(l.length <= 78, l)
  const [alt] = m.parts, [plain, html] = alt.parts
  assert.match(h(m, 'content-type')!, /^multipart\/mixed/); assert.match(h(alt, 'content-type')!, /^multipart\/alternative/)
  assert.equal(decoded(plain).toString('utf8'), '안녕하세요.\r\n확인 부탁드립니다.\r\n\r\n홍길동\r\n더위클리\r\n')
  assert.match(decoded(html).toString('utf8'), /안녕하세요\.<br>\r\n확인 부탁드립니다\./)
  assert.equal(h(made({ subject: 'Hello there' }), 'subject'), 'Hello there')
  assert.equal(words(h(made({ subject: '=?UTF-8?B?eA==?= x' }), 'subject')!), '=?UTF-8?B?eA==?= x')
})

test('encoded words stay under 75 characters and never split a letter', () => {
  for (const w of encodedWords('가나다라마바사아자차카타파하🙂'.repeat(12)).split('\r\n ')) {
    assert.ok(w.length <= 75)
    assert.ok(!Buffer.from(w.slice(10, -2), 'base64').toString('utf8').includes('\ufffd'))
  }
})

test('attachments: names (decomposed, long, tricky) and bytes survive', () => {
  const bytes = new Uint8Array(100_003).map((_, i) => (i * 31 + (i >> 7)) & 255)
  const long = '가나브랜드 여름 팝업스토어 공간 디자인 제안서 최종본 '.repeat(6) + '.pdf'
  const names = ['견적서 (가나브랜드) 2차.pdf'.normalize('NFD'), long, 'plan-01.pdf', '../a"b;c%\r\nBcc: x@y.example.txt', "it's 100% ok; name=x.xlsx"]
  const m = made({ files: names.map((name, i) => ({ name, mime: i === 3 ? 'message/rfc822' : 'application/pdf', data: base64Lines(bytes.subarray(0, bytes.length - i)) })) })
  assert.equal(m.parts.length, 1 + names.length)
  m.parts.slice(1).forEach((p, i) => {
    const want = fileName(names[i])
    assert.equal(param(h(p, 'content-disposition')!, 'filename'), want)
    assert.equal(param(h(p, 'content-type')!, 'name'), want)
    assert.ok(decoded(p).equals(Buffer.from(bytes.subarray(0, bytes.length - i))))
    for (const l of p.raw.split('\r\n')) assert.ok(l.length <= 90, l)
    assert.ok(p.body.toString('latin1').split('\r\n').every(l => l.length <= 76))
    assert.equal(h(p, 'bcc'), null)
  })
  assert.equal(fileName(names[0]), '견적서 (가나브랜드) 2차.pdf')
  assert.ok(!/[\\/\r\n]/.test(fileName(names[3])))
  assert.match(h(m.parts[4], 'content-type')!, /^application\/octet-stream/)
  assert.equal(h(m, 'bcc'), null)
  for (const n of [0, 1, 2, 3, 56, 57, 58, 114, 115]) assert.ok(Buffer.from(Buffer.from(base64Lines(bytes.subarray(0, n))).toString('latin1'), 'base64').equals(Buffer.from(bytes.subarray(0, n))))
})

test('nothing can be slipped into the headers', () => {
  for (const o of [
    { subject: '안녕\r\nBcc: x@y.example' }, { subject: 'a\nb' }, { subject: 'a\u2028b' }, { subject: '  ' }, { name: '홍길동\r\nBcc: x@y.example' },
    { to: ['kim@brand.example\r\nBcc: x@y.example'] }, { to: ['a@b.example, c@d.example'] }, { cc: ['<a@b.example>'] }, { bcc: ['한글@b.example'] }, { to: [] }, { to: ['a@localhost'] }, { from: 'x\n@y.example' }, { body: ' \n' }, { id: 'x\r\ny' },
  ] as Partial<MailInput>[]) assert.throws(() => buildMail(mail(o)), JSON.stringify(o))
  const m = made({ reply: { messageId: '<ok@x.example>', references: ['<bad\r\nBcc: a@b.example>', '<first@x.example>'] } })
  assert.deepEqual([h(m, 'in-reply-to'), h(m, 'references'), h(m, 'bcc')], ['<ok@x.example>', '<first@x.example> <ok@x.example>', null])
  assert.equal(h(made({ reply: { messageId: '<a>\r\nBcc: q@q.example', references: [] } }), 'in-reply-to'), null)
})

test('html is escaped, links only https, no pictures', () => {
  const s = htmlBody('<img src=x onerror=alert(1)> & "q"\nhttps://site.example/a?b=1&c=2를 보세요. (https://b.example/길)\njavascript:alert(1) http://c.example', '<b>서명</b>')
  assert.ok(!/<img|<b>|<script/i.test(s))
  assert.deepEqual([...s.matchAll(/href="([^"]*)"/g)].map(x => x[1]), ['https://site.example/a?b=1&amp;c=2', 'https://b.example/%EA%B8%B8'])
  assert.match(s, /c=2<\/a>를 보세요\./)
})

test('small readers', () => {
  assert.deepEqual(addressesIn('"Lee, B <x@evil.example>" <B@X.example>, c@y.example (note, z@z.example); 팀: d@y.example, 깨짐'), ['b@x.example', 'c@y.example', 'd@y.example'])
  assert.deepEqual(['견적 문의', 'RE: 견적', 'Re[2]: 견적', '회신: 견적', 'a\r\nBcc: b'].map(replySubject), ['Re: 견적 문의', 'RE: 견적', 'Re[2]: 견적', '회신: 견적', 'Re: a Bcc: b'])
  assert.equal(senderName('AR', '홍길동'), '아트리어디자인스튜디오 홍길동')
  assert.throws(() => senderName('XX', '홍길동'))
})

// ---------------------------------------------------------------- 보내는 차례
const jwt = (o: object) => 'Bearer ' + ['{}', JSON.stringify(o), 'sig'].map(x => Buffer.from(x).toString('base64url')).join('.')
const USER = jwt({ role: 'authenticated', sub: ME })
const AT = '2026-12-30T01:02:03.456Z', TRY = 'cccccccc-0000-4000-8000-000000000001', BYTES = Buffer.from('가짜 PDF 내용 \x00\x01\xff', 'latin1')
const sha = async (b: Uint8Array) => Buffer.from(await crypto.subtle.digest('SHA-256', new Uint8Array(b))).toString('hex')
const row = (o: Partial<OutRow> = {}): OutRow => ({ id: ID, author_id: ME, company: 'TW', to_addrs: ['kim@brand.example'], cc_addrs: [], bcc_addrs: [], subject: '견적서', body: '확인 부탁드립니다.', sign: '홍길동', files: [], reply_mail: null, status: '보내는 중', asked_at: new Date(NOW).toISOString(), attempt: TRY, from_addr: FROM, ...o })
const driveFile = { src: 'drive' as const, id: DRIVE_ID, name: '견적서.pdf'.normalize('NFD'), size: BYTES.length, mime: 'application/pdf', modified_at: '2026-12-30T01:02:03.456+00:00' }
type Route = (url: URL, init: RequestInit) => Response | Promise<Response> | undefined
const J = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status })

function world(o: { row?: Partial<OutRow>; route?: Route; deps?: Partial<Deps>; take?: string; doneFails?: number; doneSays?: string } = {}) {
  const calls: { url: URL; init: RequestInit }[] = [], rpcs: { name: string; args: Record<string, unknown> }[] = []
  let fails = o.doneFails ?? 0
  const d: Deps = {
    fetch: (async (u: string | URL, init: RequestInit = {}) => {
      const url = new URL(u); calls.push({ url, init })
      const own = await o.route?.(url, init)
      if (own) return own
      if (url.host === 'oauth2.googleapis.com') return J({ access_token: 'tok', scope: 'https://www.googleapis.com/auth/drive https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send' })
      if (url.pathname.endsWith('/profile')) return J({ emailAddress: 'Office@Example.com' })
      if (url.pathname.endsWith('/messages/send')) return J({ id: 'abc123', threadId: 'abc100' })
      if (url.pathname === `/drive/v3/files/${DRIVE_ID}`) return url.searchParams.get('alt') === 'media' ? new Response(BYTES) : J({ mimeType: 'application/pdf', size: String(BYTES.length), modifiedTime: AT, sha256Checksum: await sha(BYTES) })
      throw new Error('모르는 주소 ' + url)
    }) as typeof fetch,
    now: () => NOW, wait: async () => undefined,
    user: async () => ME, person: async id => ({ id, name: '홍길동', active: true, is_agent: false, role: 'member' }),
    rpc: async (name, args) => {
      rpcs.push({ name, args })
      if (name === 'mail_send_take') return o.take ? { data: null, error: { message: o.take } } : { data: row(o.row), error: null }
      return fails-- > 0 ? { data: null, error: { message: 'x' } } : { data: o.doneSays ? { status: o.doneSays, again: true } : null, error: null }
    },
    google: async () => ({ clientId: 'c', clientSecret: 's', refreshToken: 'r' }), account: async () => FROM,
    outbox: async () => row(o.row), mail: async () => null, companyDoc: async () => null, companyUrl: async p => 'https://files.example/' + p, own: async a => a.filter(x => x.endsWith('@example.com')), ...o.deps,
  }
  const posts = () => calls.filter(c => c.url.pathname.endsWith('/messages/send')), dones = () => rpcs.filter(r => r.name === 'mail_send_done').map(r => r.args)
  return { d, calls, rpcs, posts, dones, send: (b: object = {}) => handle(USER, { action: 'send', id: ID, rev: 3, seen: ['f|지난 차수'], from: FROM, ...b }, d) }
}
async function uploaded(init: RequestInit) {
  const type = new Headers(init.headers).get('content-type')!, blob = Buffer.from(await (init.body as Blob).arrayBuffer())
  const p = parse(Buffer.concat([Buffer.from(`Content-Type: ${type}\r\n\r\n`), blob]))
  assert.match(type, /^multipart\/related/); assert.equal(p.parts.length, 2); assert.equal(h(p.parts[1], 'content-type'), 'message/rfc822')
  return { meta: JSON.parse(p.parts[0].body.toString()), mail: parse(p.parts[1].body) }
}

test('a normal send: lock first, one POST, exact bytes, recorded once', async () => {
  const w = world({ row: { files: [driveFile] } }), r = await w.send()
  assert.deepEqual(r, { status: 200, body: { status: '보냄', gmail_id: 'abc123', thread_id: 'abc100' } })
  assert.deepEqual(w.rpcs[0], { name: 'mail_send_take', args: { p_user: ME, p_id: ID, p_rev: 3, p_seen: ['f|지난 차수'] } })
  assert.equal(w.posts().length, 1)
  assert.equal(w.posts()[0].url.href, 'https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=multipart')
  assert.equal(w.posts()[0].init.redirect, 'error')
  assert.deepEqual(w.dones(), [{ p_id: ID, p_outcome: 'sent', p_gmail: 'abc123', p_thread: 'abc100', p_error: null, p_attempt: TRY }])
  const { meta, mail: m } = await uploaded(w.posts()[0].init)
  assert.deepEqual(meta, {})
  assert.equal(words(h(m, 'from')!), `더위클리 홍길동 <${FROM}>`)
  assert.equal(param(h(m.parts[1], 'content-disposition')!, 'filename'), '견적서.pdf')
  assert.ok(decoded(m.parts[1]).equals(BYTES))
  assert.ok(w.calls.filter(c => c.url.pathname.startsWith('/drive')).every(c => (c.init.method ?? 'GET') === 'GET'))
})

test('take refused: no Google call at all and the state is left alone', async () => {
  for (const [take, shown] of [['방금 같은 메일을 보냈습니다.', '방금 같은 메일을 보냈습니다.'], ['connection reset', '지금은 보낼 수 없습니다. 잠시 뒤 다시 눌러 주세요.']]) {
    const w = world({ take }), r = await w.send()
    assert.deepEqual(r, { status: 409, body: { error: shown } })
    assert.deepEqual([w.calls.length, w.dones().length], [0, 0])
  }
  for (const b of [{ id: 'x' }, { rev: '3' }, { rev: null }]) { const w = world(); assert.equal((await w.send(b)).status, 400); assert.equal(w.rpcs.length, 0) }
})

test('only a signed-in human member', async () => {
  const cases: [string | null, Partial<Deps>, number][] = [
    [null, {}, 401], ['Bearer sb_secret_x', {}, 401], [jwt({ role: 'service_role' }), {}, 403], [jwt({ role: 'anon' }), {}, 403], [jwt({ role: 'service_role', sub: ME }), {}, 403],
    [USER, { user: async () => null }, 401], [USER, { user: async () => BOSS }, 401], [USER, { person: async () => null }, 403],
    [USER, { person: async id => ({ id, name: '봇', active: true, is_agent: true, role: 'admin' }) }, 403], [USER, { person: async id => ({ id, name: '봇', active: true, is_agent: null, role: 'member' }) }, 403],
    [USER, { person: async id => ({ id, name: '퇴사', active: false, is_agent: false, role: 'member' }) }, 403],
  ]
  for (const [auth, deps, status] of cases) for (const action of ['send', 'check', 'reply']) {
    const w = world({ deps }), r = await handle(auth, { action, id: ID, rev: 1, mail_id: 'aa' }, w.d)
    assert.equal(r.status, status); assert.deepEqual([w.calls.length, w.rpcs.length], [0, 0])
  }
  assert.equal((await handle(USER, { action: 'schedule' }, world().d)).status, 400)
  assert.equal((await handle(USER, null, world().d)).status, 400)
})

test('what the POST answer means', async () => {
  const err = (code: number) => J({ error: { code, message: 'no' } }, code)
  const cases: [string, () => Response | never, string][] = [
    ['400', () => err(400), 'rejected'], ['401', () => err(401), 'rejected'], ['403', () => err(403), 'rejected'], ['404', () => err(404), 'rejected'], ['413', () => err(413), 'rejected'], ['429', () => err(429), 'rejected'],
    ['bad address', () => J({ error: { message: 'Invalid To header' } }, 400), 'rejected'],
    ['400 html', () => new Response('<html>', { status: 400 }), 'unknown'], ['400 empty json', () => J({}, 400), 'unknown'], ['408', () => err(408), 'unknown'], ['409', () => err(409), 'unknown'],
    ['500', () => err(500), 'unknown'], ['502', () => new Response('bad', { status: 502 }), 'unknown'], ['503', () => err(503), 'unknown'],
    ['200 unreadable', () => new Response('ok'), 'unknown'], ['200 empty', () => new Response(''), 'unknown'], ['200 null', () => J(null), 'unknown'], ['200 no id', () => J({ threadId: 'a1' }), 'unknown'], ['200 odd id', () => J({ id: 'a\nb' }), 'unknown'],
    ['200 id only', () => J({ id: 'ab1' }), 'sent'],
    ['network', () => { throw new TypeError('reset') }, 'unknown'], ['timeout', () => { throw new DOMException('t', 'TimeoutError') }, 'unknown'],
  ]
  const label: Record<string, string> = { sent: '보냄', rejected: '보내지 못함', unknown: '확인 필요' }
  for (const [name, answer, outcome] of cases) {
    const w = world({ route: u => (u.pathname.endsWith('/messages/send') ? answer() : undefined) }), r = await w.send()
    assert.equal(w.posts().length, 1, name)
    assert.deepEqual([w.dones().length, w.dones()[0].p_outcome, r.body.status, r.status], [1, outcome, label[outcome], 200], name)
    assert.equal(typeof r.body.error, outcome === 'sent' ? 'undefined' : 'string', name)
  }
})

test('problems before the POST never send and say why', async () => {
  const drive = (meta: object, media: BodyInit = BYTES): Route => u => (u.pathname.startsWith('/drive') ? (u.searchParams.get('alt') === 'media' || u.pathname.endsWith('/export') ? new Response(media) : J({ mimeType: 'application/pdf', size: String(BYTES.length), modifiedTime: AT, ...meta })) : undefined)
  const scope = (s?: string): Route => u => (u.host.startsWith('oauth2') ? J({ access_token: 'tok', ...(s === undefined ? {} : { scope: s }) }) : undefined)
  const files = { files: [driveFile] }, company = (o: object) => ({ files: [{ ...driveFile, src: 'company' as const, id: DOC, ...o }] })
  const cases: [string, Parameters<typeof world>[0], RegExp][] = [
    ['no connection', { deps: { google: async () => null } }, /연결되지/], ['token refused', { route: u => (u.host.startsWith('oauth2') ? J({ error: 'invalid_grant' }, 400) : undefined) }, /다시 연결/],
    ['read-only scope', { route: scope('https://www.googleapis.com/auth/gmail.readonly') }, /보내기 권한/], ['scope unknown', { route: scope() }, /보내기 권한/],
    ['other account', { route: u => (u.pathname.endsWith('/profile') ? J({ emailAddress: 'me@other.example' }) : undefined) }, /회사 계정과 다릅니다/], ['account is not the address shown', { deps: { account: async () => 'new@example.com' }, route: u => (u.pathname.endsWith('/profile') ? J({ emailAddress: 'new@example.com' }) : undefined) }, /화면에 보인 주소와 달라/], ['account not set', { deps: { account: async () => null } }, /회사 계정과 다릅니다/],
    ['profile down', { route: u => (u.pathname.endsWith('/profile') ? J({}, 503) : undefined) }, /준비하지 못해/], ['someone else’s row', { row: { author_id: BOSS } }, /다시 열어/],
    ['changed', { row: files, route: drive({ modifiedTime: '2026-12-30T01:02:04.456Z' }) }, /'견적서\.pdf'이 그 사이 바뀌었습니다/], ['changed backwards', { row: files, route: drive({ modifiedTime: '2026-12-29T01:02:03.456Z' }) }, /바뀌었습니다/],
    ['no time stored', { row: { files: [{ ...driveFile, modified_at: null }] } }, /바뀌었습니다/],
    ['trashed', { row: files, route: drive({ trashed: true }) }, /찾지 못했습니다/], ['gone', { row: files, route: u => (u.pathname.startsWith('/drive') ? J({}, 404) : undefined) }, /찾지 못했습니다/],
    ['swapped while downloading', { row: files, route: drive({ sha256Checksum: 'ab'.repeat(32) }) }, /바뀌었습니다/], ['cut short', { row: files, route: drive({ size: '999' }) }, /바뀌었습니다/],
    ['Google document too big for PDF', { row: files, route: u => (u.pathname.endsWith('/export') ? J({ error: { errors: [{ reason: 'exportSizeLimitExceeded' }] } }, 403) : u.pathname.startsWith('/drive') ? J({ mimeType: 'application/vnd.google-apps.presentation', modifiedTime: AT }) : undefined) }, /PDF 로 바꾸기에는 너무 큰 문서/],
    ['Drive is only busy', { row: files, route: u => (u.pathname.endsWith('/export') ? J({ error: { errors: [{ reason: 'userRateLimitExceeded' }] } }, 403) : u.pathname.startsWith('/drive') ? J({ mimeType: 'application/vnd.google-apps.presentation', modifiedTime: AT }) : undefined) }, /받지 못했습니다\. 잠시 뒤/],
    ['Gmail is only busy', { route: u => (u.pathname.endsWith('/profile') ? J({ error: { errors: [{ reason: 'rateLimitExceeded' }] } }, 403) : undefined) }, /잠시 막았습니다/], ['no permission', { route: u => (u.pathname.endsWith('/profile') ? J({ error: { errors: [{ reason: 'insufficientPermissions' }] } }, 403) : undefined) }, /권한이 없습니다/],
    ['folder', { row: files, route: drive({ mimeType: 'application/vnd.google-apps.folder', size: undefined }) }, /붙일 수 없는/],
    ['big by its own word', { row: files, route: drive({ size: String(MAX_BYTES + 1) }) }, /18MB/], ['big while reading', { row: files, route: drive({ size: '10' }, new Uint8Array(MAX_BYTES + 1)) }, /18MB/],
    ['two that add up', { row: { files: [driveFile, driveFile] }, route: drive({ size: undefined }, new Uint8Array(MAX_BYTES / 2 + 1)) }, /18MB/],
    ['admin-only document', { row: company({}), deps: { companyDoc: async () => ({ file_path: 'team/a', admin_only: true, updated_at: AT }) } }, /찾지 못했습니다/], ['admin folder', { row: company({}), deps: { companyDoc: async () => ({ file_path: 'admin/a', admin_only: false, updated_at: AT }) } }, /찾지 못했습니다/],
    ['company file replaced', { row: company({}), deps: { companyDoc: async () => ({ file_path: 'team/a', admin_only: false, updated_at: '2026-12-31T00:00:00Z' }) } }, /바뀌었습니다/],
    ['bad address in the row', { row: { to_addrs: ['a@b.example\r\nBcc: c@d.example'] } }, /주소를 확인/], ['thread unreadable', { row: { reply_mail: 'aa', reply: { thread_id: 'a100' } }, route: u => (u.pathname.includes('/threads/') ? J({}, 500) : undefined) }, /준비하지 못해/],
  ]
  for (const [name, o, why] of cases) {
    const w = world(o), r = await w.send()
    assert.equal(w.posts().length, 0, name)
    assert.deepEqual([w.dones().length, w.dones()[0].p_outcome, r.body.status], [1, 'rejected', '보내지 못함'], name)
    assert.match(String(r.body.error), why, name); assert.equal(w.dones()[0].p_error, r.body.error)
  }
})

test('company documents and Google documents', async () => {
  const w = world({
    row: { files: [{ src: 'company', id: DOC, name: '사업자등록증.pdf', size: 3, mime: 'application/pdf', modified_at: '2026-12-30T01:02:03.456789+00:00' }, { ...driveFile, name: '일정표', mime: 'application/vnd.google-apps.spreadsheet', size: null }] },
    deps: { companyDoc: async () => ({ file_path: 'team/x.pdf', admin_only: false, updated_at: '2026-12-30T01:02:03.456789+00:00' }) },
    route: u => (u.host === 'files.example' ? new Response('CO!') : u.pathname.endsWith('/export') ? new Response('%PDF-x') : u.pathname.startsWith('/drive') ? J({ mimeType: 'application/vnd.google-apps.spreadsheet', modifiedTime: AT }) : undefined),
  })
  assert.equal((await w.send()).body.status, '보냄')
  const { mail: m } = await uploaded(w.posts()[0].init)
  assert.deepEqual(m.parts.slice(1).map(p => [param(h(p, 'content-disposition')!, 'filename'), h(p, 'content-type')!.split(';')[0], decoded(p).toString()]), [['사업자등록증.pdf', 'application/pdf', 'CO!'], ['일정표.pdf', 'application/pdf', '%PDF-x']])
  const co = w.calls.find(c => c.url.host === 'files.example')!
  assert.equal(new Headers(co.init.headers).get('authorization'), null) // 구글 열쇠를 다른 곳에 보내지 않음
})

test('a reply joins the conversation at its last real message', async () => {
  const thread = (messages: object[] | null): Route => u => (u.pathname.includes('/threads/') ? (messages ? J({ messages }) : J({}, 404)) : undefined)
  const msg = (id: string, labelIds: string[], refs = '') => ({ labelIds, payload: { headers: [{ name: 'Message-Id', value: id }, { name: 'References', value: refs }] } })
  const run = async (thread_id: string | null, route?: Route) => { const w = world({ row: { reply_mail: 'aa', reply: { thread_id } }, route }); assert.equal((await w.send()).body.status, '보냄'); return { w, ...(await uploaded(w.posts()[0].init)) } }
  const a = await run('a100', thread([msg('<1@x.example>', []), msg('<2@x.example>', ['INBOX'], '<0@x.example>\r\n <1@x.example>'), msg('<d@x.example>', ['DRAFT']), msg('<t@x.example>', ['TRASH'])]))
  assert.deepEqual([a.meta, h(a.mail, 'in-reply-to'), h(a.mail, 'references')], [{ threadId: 'a100' }, '<2@x.example>', '<0@x.example> <1@x.example> <2@x.example>'])
  const gone = await run('a100', thread(null)); assert.deepEqual([gone.meta, h(gone.mail, 'in-reply-to')], [{}, null])
  for (const t of ['naver-12ab', null]) { const naver = await run(t); assert.deepEqual([naver.meta, h(naver.mail, 'in-reply-to'), naver.w.calls.some(c => c.url.pathname.includes('/threads/'))], [{}, null, false]) }
})

test('recording is retried, and a lost record never looks like "try again"', async () => {
  const ok = world({ doneFails: 2 }); assert.equal((await ok.send()).body.status, '보냄'); assert.deepEqual([ok.dones().length, ok.posts().length], [3, 1])
  const lost = world({ doneFails: 9 }), r = await lost.send()
  assert.deepEqual([r.body.status, r.body.gmail_id, lost.dones().length, lost.posts().length], ['확인 필요', 'abc123', 3, 1]); assert.match(String(r.body.error), /나갔지만/)
  const pre = world({ doneFails: 9, deps: { google: async () => null } }); assert.equal((await pre.send()).body.status, '확인 필요'); assert.equal(pre.posts().length, 0)
})

test('a late answer of an earlier try reports what the row says now', async () => {
  const w = world({ doneSays: '보냄', route: u => (u.pathname.endsWith('/messages/send') ? J({ error: { message: 'no' } }, 400) : undefined) }), r = await w.send()
  assert.equal(r.body.status, '보냄'); assert.equal(w.dones()[0].p_attempt, TRY)
})

test('check: finds the mail by its number, waits, then gives up', async () => {
  const ago = (min: number, status = '확인 필요') => ({ status, asked_at: new Date(NOW - min * 60_000).toISOString() })
  const box = (ids: string[], mine?: string, next?: string, acct = FROM): Route => u => {
    if (u.pathname.endsWith('/profile')) return J({ emailAddress: acct })
    if (u.pathname.endsWith('/messages')) return J({ messages: ids.map(id => ({ id })), nextPageToken: next })
    const id = u.pathname.match(/\/messages\/([a-f0-9]+)$/)?.[1]
    return id ? J({ id, threadId: 'c1', payload: { headers: id === mine ? [{ name: 'X-Wkly-Mail', value: ID }] : [] } }) : undefined
  }
  const run = async (o: Parameters<typeof world>[0], deps = {}) => { const w = world({ ...o, deps }), r = await handle(USER, { action: 'check', id: ID }, w.d); assert.equal(w.posts().length, 0); return { w, r, got: [r.body.status, w.dones().map(x => x.p_outcome)] } }
  const many = Array.from({ length: 20 }, (_, i) => 'e' + i)
  const f = await run({ row: ago(1), route: box(many, 'e17') })
  assert.deepEqual(f.got, ['보냄', ['sent']]); assert.deepEqual([f.w.dones()[0].p_gmail, f.w.dones()[0].p_thread], ['e17', 'c1'])
  const q = f.w.calls.find(c => c.url.pathname.endsWith('/messages'))!.url.searchParams
  assert.match(q.get('q')!, new RegExp(`^in:sent after:${(NOW - 60_000 - 120_000) / 1000} before:`)); assert.equal(q.get('includeSpamTrash'), 'true')
  assert.deepEqual((await run({ row: ago(5), route: box(many) })).got, ['확인 필요', []])
  assert.deepEqual((await run({ row: ago(5, '보내는 중'), route: box(many, 'e3') })).got, ['보냄', ['sent']])
  const young = await run({ row: ago(1, '보내는 중') }); assert.deepEqual([young.got, young.w.calls.length], [['보내는 중', []], 0])
  const no = await run({ row: ago(11), route: box(many) }); assert.deepEqual(no.got, ['보내지 못함', ['rejected']]); assert.equal(no.r.body.error, '보내지지 않았습니다. 다시 보내 주세요.')
  assert.deepEqual((await run({ row: ago(60), route: box(many, undefined, 'more') })).got, ['확인 필요', []]) // 끝까지 못 봤으면 '안 나감'이라 하지 않음
  assert.deepEqual((await run({ row: ago(60), route: u => (u.pathname.endsWith('/messages') ? J({}, 503) : undefined) })).got, ['확인 필요', []])
  const half = box(many); assert.deepEqual((await run({ row: ago(60), route: (u, i) => (u.pathname.endsWith('/e5') ? J({}, 500) : half(u, i)) })).got, ['확인 필요', []])
  // 그사이 다른 구글 계정이 연결됐거나 어느 계정이었는지 모르면 '안 나감'이라 하지 않음 · 찾은 것은 그대로 보냄
  const moved = await run({ row: ago(60), route: box(many, undefined, undefined, 'new@example.com') }); assert.deepEqual(moved.got, ['확인 필요', []]); assert.match(String(moved.r.body.error), /office@example\.com/)
  assert.deepEqual((await run({ row: { ...ago(60), from_addr: null }, route: box(many) })).got, ['확인 필요', []])
  assert.deepEqual((await run({ row: ago(60), route: box(many, 'e3', undefined, 'new@example.com') })).got, ['보냄', ['sent']])
  // 결과는 읽은 그 시도의 것으로만 · 그사이 다시 누른 것이면 지금 상태를 말함
  assert.equal(no.w.dones()[0].p_attempt, TRY); assert.equal((await run({ row: ago(11), route: box(many), doneSays: '보내는 중' })).r.body.status, '보내는 중')
  const sent = await run({ row: { status: '보냄', gmail_id: 'aa' } }); assert.deepEqual([sent.got, sent.w.calls.length], [['보냄', []], 0])
  assert.equal((await run({ row: { ...ago(11), author_id: BOSS } })).r.status, 404)
  assert.deepEqual((await run({ row: { ...ago(11), author_id: BOSS }, route: box(many) }, { person: async (id: string) => ({ id, name: '관리자', active: true, is_agent: false, role: 'admin' }) })).got, ['보내지 못함', ['rejected']])
})

test('reply-all leaves our own addresses out', async () => {
  const run = async (m: object, headers: Record<string, string> | number) => {
    const w = world({ deps: { mail: async () => ({ id: 'aa', thread_id: 'a1', from_addr: null, to_addr: null, subject: null, labels: null, ...m }) }, route: u => (/\/messages\/aa$/.test(u.pathname) ? (typeof headers === 'number' ? J({}, headers) : J({ payload: { headers: Object.entries(headers).map(([name, value]) => ({ name, value })) } })) : undefined) })
    return { w, r: await handle(USER, { action: 'reply', mail_id: 'aa' }, w.d) }
  }
  const got = await run({}, { From: '"김, 하나" <Kim@Brand.example>', To: 'office@example.com, lee@brand.example', Cc: 'staff@example.com, park@other.example, kim@brand.example', Subject: '견적 문의' })
  assert.deepEqual(got.r.body, { to: ['kim@brand.example'], cc: ['lee@brand.example', 'park@other.example'], subject: 'Re: 견적 문의' })
  assert.equal(got.w.rpcs.length, 0)
  assert.deepEqual((await run({}, { From: 'form@brand.example', 'Reply-To': 'desk@brand.example', To: 'office@example.com', Subject: 'Re: 안내' })).r.body, { to: ['desk@brand.example'], cc: [], subject: 'Re: 안내' })
  assert.deepEqual((await run({ labels: ['SENT'] }, { From: 'office@example.com', To: 'kim@brand.example', Cc: 'staff@example.com, lee@brand.example', Subject: 'a' })).r.body, { to: ['kim@brand.example'], cc: ['lee@brand.example'], subject: 'Re: a' })
  assert.deepEqual((await run({ from_addr: 'kim@brand.example', to_addr: 'office@example.com', subject: '적어 둔 제목' }, 404)).r.body, { to: ['kim@brand.example'], cc: [], subject: 'Re: 적어 둔 제목' })
  assert.equal((await run({}, 503)).r.status, 502)
  const nav = await run({ id: 'naver-x', thread_id: 'naver-1', from_addr: 'kim@naver.example', subject: '문의' }, 500); assert.deepEqual([nav.r.body, nav.w.calls.length], [{ to: ['kim@naver.example'], cc: [], subject: 'Re: 문의' }, 0])
})

test('18MB goes out in one piece without taking long', async () => {
  const big = new Uint8Array(MAX_BYTES).map((_, i) => i * 7), w = world({ row: { files: [{ ...driveFile, size: MAX_BYTES }] }, route: u => (u.pathname.startsWith('/drive') ? (u.searchParams.get('alt') ? new Response(big) : J({ mimeType: 'application/pdf', size: String(MAX_BYTES), modifiedTime: AT })) : undefined) })
  assert.equal((await w.send()).body.status, '보냄')
  const blob = Buffer.from(await (w.posts()[0].init.body as Blob).arrayBuffer()), at = blob.indexOf('Content-Disposition: attachment'), start = blob.indexOf('\r\n\r\n', at) + 4
  assert.ok(Buffer.from(blob.subarray(start, blob.indexOf('\r\n--', start)).toString('latin1'), 'base64').equals(Buffer.from(big)))
  assert.ok(blob.length < 26 * 1024 * 1024)
})

test('the function stays a human-only, one-POST path', () => {
  const dir = new URL('../supabase/functions/mail-send/', import.meta.url), send = readFileSync(new URL('send.ts', dir), 'utf8'), index = readFileSync(new URL('index.ts', dir), 'utf8')
  assert.equal(send.match(/messages\/send\?/g)?.length, 1)
  assert.ok(!/console\.|from\('review_mails'\)|x-sync-key|Deno\.cron/.test(send + index))
  assert.ok(!/method: '(PATCH|PUT|DELETE)'/.test(send + index))
})
