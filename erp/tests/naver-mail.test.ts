import { test } from 'node:test'
import assert from 'node:assert/strict'
import { Imap, loginId, parseResponse, quote, retryAt } from '../supabase/functions/naver-mail/imap.ts'
import {
  bin, cleanRow, cleanText, decodeWords, fetchMap, imapDate, internalDate, isSentFolder, mailId, mailboxName, parseAddress,
  parseHeaders, previewPart, skipFolder, snippet, threadId, walkStructure,
} from '../supabase/functions/naver-mail/mime.ts'
import { naverPwHint } from '../src/lib/naverPw.ts'

const enc = (s: string) => new TextEncoder().encode(s)
const latin = (u: Uint8Array) => String.fromCharCode(...u)
const b64 = (u: Uint8Array) => btoa(latin(u))
// EUC-KR bytes for '안녕' (C8 C8 B3 E7 is wrong; real: 안=BEC8 녕=B3E7)
const eucAnnyeong = new Uint8Array([0xbe, 0xc8, 0xb3, 0xe7])

test('header words: UTF-8 B, EUC-KR B, Q, raw 8-bit UTF-8, adjacent words join', () => {
  assert.equal(decodeWords(`=?UTF-8?B?${b64(enc('견적 요청'))}?=`), '견적 요청')
  assert.equal(decodeWords(`=?ks_c_5601-1987?B?${b64(eucAnnyeong)}?=하세요`), '안녕하세요')
  assert.equal(decodeWords('=?utf-8?Q?Re=3A_=ED=8C=9D=EC=97=85?='), 'Re: 팝업')
  assert.equal(decodeWords(latin(enc('팝업 견적'))), '팝업 견적')
  assert.equal(decodeWords(`=?UTF-8?B?${b64(enc('하이'))}?= =?UTF-8?B?${b64(enc('브'))}?=`), '하이브')
})

test('addresses, dates and ids', () => {
  assert.deepEqual(parseAddress(`=?UTF-8?B?${b64(enc('김담당'))}?= <Kim@Brand.CO.KR>`), { name: '김담당', email: 'kim@brand.co.kr' })
  assert.deepEqual(parseAddress('a@b.com'), { name: null, email: 'a@b.com' })
  assert.deepEqual(parseAddress(undefined), { name: null, email: null })
  assert.equal(internalDate('30-Nov-2026 22:00:00 +0900'), '2026-11-30T13:00:00.000Z')
  assert.equal(internalDate(' 1-Jan-2025 00:00:00 -0500'), '2025-01-01T05:00:00.000Z')
  assert.equal(internalDate('nonsense'), null)
  assert.equal(imapDate('2025-01-01'), '1-Jan-2025')
  const h = parseHeaders('Message-ID: <m2@x>\r\nIn-Reply-To: <m1@x>\r\nReferences: <m0@x>\r\n <m1@x>\r\nSubject: a\r\n')
  assert.equal(h['references'], '<m0@x> <m1@x>')
  assert.match(mailId(h, 'f'), /^naver:[0-9a-z]+$/)
  assert.equal(mailId(h, 'f'), mailId({ 'message-id': '<m2@x>' }, 'other'), 'same Message-ID → same id in any folder')
  assert.equal(threadId(h, 'f'), threadId({ 'message-id': '<m0@x>' }, 'g'), 'reply joins the root conversation')
  assert.match(threadId({}, 'INBOX:1:5'), /^naver-/)
})

test('BODYSTRUCTURE: text part, attachments with RFC 2231 / 2047 names', () => {
  const name2231 = "utf-8''" + encodeURIComponent('견적서.pdf')
  const st = [
    [
      ['TEXT', 'PLAIN', ['CHARSET', 'euc-kr'], null, null, 'BASE64', '120', '3', null, null, null],
      ['TEXT', 'HTML', ['CHARSET', 'utf-8'], null, null, 'QUOTED-PRINTABLE', '400', '9', null, null, null],
      'ALTERNATIVE', ['BOUNDARY', 'b1'], null, null,
    ],
    ['APPLICATION', 'PDF', ['NAME', 'x.pdf'], null, null, 'BASE64', '9999', null, ['ATTACHMENT', ['FILENAME*', name2231]], null],
    ['IMAGE', 'PNG', ['NAME', `=?UTF-8?B?${b64(enc('도면'))}?=.png`], null, null, 'BASE64', '100', null, ['INLINE', null], null],
    'MIXED', ['BOUNDARY', 'b0'], null, null,
  ]
  const parts = walkStructure(st)
  assert.deepEqual(parts.map(p => p.path), ['1.1', '1.2', '2', '3'])
  assert.deepEqual(parts.filter(p => p.attachment).map(p => p.name), ['견적서.pdf', '도면.png'])
  const pp = previewPart(parts)!
  assert.equal(pp.path, '1.1')
  assert.equal(pp.charset, 'euc-kr')
  // single-part message: the body is part 1
  assert.equal(walkStructure(['TEXT', 'HTML', ['CHARSET', 'UTF-8'], null, null, '7BIT', '10', '1', null, null, null])[0].path, '1')
})

test('snippet: base64 EUC-KR cut mid-group, quoted-printable HTML with entities', () => {
  const body = b64(new Uint8Array([...eucAnnyeong, 0x20, ...eucAnnyeong]))
  assert.equal(snippet(body.slice(0, 7), { encoding: 'base64', charset: 'euc-kr', subtype: 'plain' }), '안녕')
  const html = '<html><head><style>p{}</style></head><body><p>=EA=B2=AC=EC=A0=81&nbsp;&amp;</p><br>=\r\n=EC=9D=BC=EC=A0=95</body>'
  assert.equal(snippet(html, { encoding: 'quoted-printable', charset: 'utf-8', subtype: 'html' }), '견적 & 일정')
  assert.equal(snippet('x'.repeat(500), { encoding: '7bit', charset: null, subtype: 'plain' }).length, 200)
})

test('folders: modified UTF-7 names, skip trash/spam/drafts, sent detection', () => {
  assert.equal(mailboxName('&vPSwuLpUx3w-'), '보낸메일')
  assert.equal(mailboxName('A&-B'), 'A&B')
  assert.equal(skipFolder(['\\Trash'], 'Deleted Messages'), true)
  assert.equal(skipFolder([], 'Junk'), true)
  assert.equal(skipFolder(['\\HasNoChildren'], 'INBOX'), false)
  assert.equal(isSentFolder(['\\Sent'], 'x'), true)
  assert.equal(isSentFolder([], 'Sent Messages'), true)
})

test('response parser: literals, brackets with spaces, NIL, partial input', () => {
  const header = 'Subject: hi\r\n\r\n'
  const raw = `* 3 FETCH (UID 41 INTERNALDATE "30-Nov-2026 22:00:00 +0900" BODYSTRUCTURE ("TEXT" "PLAIN" ("CHARSET" "utf-8") NIL NIL "7BIT" 5 1 NIL NIL NIL) BODY[HEADER.FIELDS (FROM SUBJECT)] {${header.length}}\r\n${header})\r\nA1 OK done\r\n`
  const b = enc(raw)
  const firstEnd = raw.indexOf(')\r\nA1') + 3
  for (let cut = 1; cut < firstEnd; cut += 3) assert.equal(parseResponse(b.subarray(0, cut), 0), null, `cut ${cut}`)
  const r = parseResponse(b, 0)!
  assert.equal(r.resp.tag, '*')
  const m = fetchMap(r.resp.data[2])
  assert.equal(m.UID, '41')
  assert.equal(m['BODY[HEADER.FIELDS (FROM SUBJECT)]'], header)
  assert.deepEqual(m.BODYSTRUCTURE, ['TEXT', 'PLAIN', ['CHARSET', 'utf-8'], null, null, '7BIT', '5', '1', null, null, null])
  const t = parseResponse(b, r.next)!
  assert.equal(t.resp.tag, 'A1')
  assert.equal(t.resp.raw, 'A1 OK done')
  const list = parseResponse(enc('* LIST (\\HasNoChildren \\Sent) "/" "Sent Messages"\r\n'), 0)!
  assert.deepEqual(list.resp.data, ['LIST', ['\\HasNoChildren', '\\Sent'], '/', 'Sent Messages'])
  assert.equal(parseResponse(enc('* OK [UIDVALIDITY 7] ok\r\n'), 0)!.resp.raw, '* OK [UIDVALIDITY 7] ok')
  assert.equal(quote('a"b\\c'), '"a\\"b\\\\c"')
})

test('client: command round trip over a chunked stream, NO → error without the password', async () => {
  const replies = ['* OK IMAP ready\r\n', '* SEARCH 5 9 12\r\nA1 OK SEARCH done\r\n', 'A2 NO [AUTHENTICATIONFAILED] bad\r\n']
  let out = replies.join('')
  const written: string[] = []
  const conn = {
    async read(p: Uint8Array) { if (!out) return null; const take = out.slice(0, 9); out = out.slice(9); const e = enc(take); p.set(e); return e.length },
    async write(p: Uint8Array) { written.push(new TextDecoder().decode(p)); return p.length },
    close() {},
  }
  const imap = new Imap(conn)
  await imap.greeting()
  const rs = await imap.cmd('UID SEARCH ALL')
  assert.deepEqual(rs[0].data, ['SEARCH', '5', '9', '12'])
  await assert.rejects(imap.cmd('LOGIN "u" "secret-pass"', true), (e: Error) => e.message.startsWith('로그인 실패') && !e.message.includes('secret-pass'))
  assert.equal(written[0], 'A1 UID SEARCH ALL\r\n')
  assert.equal(bin('ÿ')[0], 255)
})

test('login: Naver takes the bare id, and a refused password rests the schedule', () => {
  assert.equal(loginId('someone@naver.com'), 'someone')
  assert.equal(loginId(' Some.one@NAVER.com '), 'Some.one')
  assert.equal(loginId('someone'), 'someone')
  const now = Date.parse('2027-01-01T00:00:00Z')
  assert.equal(retryAt('로그인 실패: NO [AUTH] "x": Authentication failed. (Please check your username, password)', now), '2027-01-01T06:00:00.000Z')
  assert.equal(retryAt('로그인 실패: NO [UNAVAILABLE] try later', now), undefined)
  assert.equal(retryAt('네이버 메일 서버 응답이 없습니다.', now), undefined)
  assert.equal(retryAt(null, now), undefined)
})

test('password hint: warns about a usual login password but never about an app-style one', () => {
  assert.equal(naverPwHint(''), '')
  assert.equal(naverPwHint(' ABCD1234EFGH '), '')
  assert.match(naverPwHint('mypassword1!'), /평소 로그인 비밀번호/)
  assert.match(naverPwHint('ABCD 1234'), /빈칸/)
})

test('text the database refuses: a cut emoji or NUL is dropped, whole emoji stay', () => {
  const cut = 'a'.repeat(199) + '🎉'
  const snip = snippet(latin(enc(cut)), { encoding: '8bit', charset: 'utf-8', subtype: 'plain' })
  assert.equal(snip.length, 200)
  assert.equal(cleanText(snip), 'a'.repeat(199))
  assert.equal(cleanText('축하 🎉 \u0000끝'), '축하 🎉 끝')
  assert.equal(cleanText('\uDF89뒤'), '뒤')
  assert.deepEqual(cleanRow(['NAVER', 'x\uD83C']), ['NAVER', 'x'])
  assert.equal(cleanRow(null), null)
  assert.equal(cleanRow(true), true)
})

test('trash inside a grouped mailbox is skipped too', () => {
  assert.equal(skipFolder([], 'Work/Deleted Items'), true)
  assert.equal(skipFolder([], 'Work/Google'), false)
  assert.equal(skipFolder([], 'Work'), false)
})
