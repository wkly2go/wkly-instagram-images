// 보내는 메일 한 통을 인터넷 표준 모양(RFC 5322 · MIME)으로 만드는 곳 (2026-12-31 · 묶음 5)
//  - 바깥을 부르지 않는 순수 계산이라 시험(tests/mail-send.test.ts)이 실제로 풀어 보며 확인한다
//  - 머리말(받는 사람 · 제목 · 파일 이름)에 줄 바꿈 · 제어 글자가 섞이면 만들지 않는다: 몰래 다른 받는 사람을 끼워 넣는 길을 막음
//  - 첨부는 큰 글자열 하나로 잇지 않고 바이트 조각으로 둔다(18MB 첨부가 메모리를 두세 배로 쓰지 않게)
//  - 그림 · 읽음 확인 · 추적 주소를 넣지 말 것

export const EMAIL = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)+$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
// eslint-disable-next-line no-control-regex
const CONTROL = /[\x00-\x1f\x7f-\x9f\u2028\u2029]/
const enc = new TextEncoder()
export class MailError extends Error {}

/** 받는 쪽에 보이는 회사 이름 (RS 프로젝트는 더위클리로 보냄) */
export const COMPANY_NAME: Record<string, string> = { AR: '아트리어디자인스튜디오', TW: '더위클리' }
export const senderName = (company: string, person: string) => {
  const c = COMPANY_NAME[company]
  if (!c) throw new MailError('보내는 회사를 다시 골라 주세요.')
  return [c, person.trim()].filter(Boolean).join(' ')
}

// ---------------------------------------------------------------- base64 (한 줄 76자)
const TABLE = enc.encode('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/')
/** 바이트를 76자마다 줄을 바꾼 base64 바이트로. 글자열을 거치지 않아 큰 첨부도 가볍다 */
export function base64Lines(src: Uint8Array): Uint8Array {
  const chars = Math.ceil(src.length / 3) * 4
  const out = new Uint8Array(chars + Math.max(0, Math.ceil(chars / 76) - 1) * 2)
  let o = 0
  for (let i = 0; i < src.length; i += 3) {
    if (i && i % 57 === 0) { out[o++] = 13; out[o++] = 10 }
    const a = src[i], b = src[i + 1] ?? 0, c = src[i + 2] ?? 0
    out[o++] = TABLE[a >> 2]
    out[o++] = TABLE[((a & 3) << 4) | (b >> 4)]
    out[o++] = i + 1 < src.length ? TABLE[((b & 15) << 2) | (c >> 6)] : 61
    out[o++] = i + 2 < src.length ? TABLE[c & 63] : 61
  }
  return out
}
const b64 = (s: string) => btoa(Array.from(enc.encode(s), x => String.fromCharCode(x)).join(''))

// ---------------------------------------------------------------- 머리말
const headerText = (s: string, what: string) => {
  const v = s.normalize('NFC')
  if (CONTROL.test(v)) throw new MailError(`${what}에 쓸 수 없는 글자(줄 바꿈 등)가 있습니다.`)
  return v
}
/** RFC 2047: 한글은 42바이트씩 끊어 여러 낱말로(한 낱말 75자 · 한 줄 78자 안). 글자 중간에서 자르지 않는다 */
export function encodedWords(text: string): string {
  const words: string[] = []
  let cur = '', size = 0
  for (const ch of text) {
    const n = enc.encode(ch).length
    if (cur && size + n > 42) { words.push(cur); cur = ''; size = 0 }
    cur += ch; size += n
  }
  if (cur) words.push(cur)
  return words.map(w => `=?UTF-8?B?${b64(w)}?=`).join('\r\n ')
}
const subjectValue = (raw: string) => {
  const s = headerText(raw, '제목')
  if (!s.trim()) throw new MailError('제목을 적어 주세요.')
  return s.length <= 65 && /^[\x21-\x7e](?:[\x20-\x7e]*[\x21-\x7e])?$/.test(s) && !s.includes('=?') ? s : encodedWords(s)
}
const address = (a: string) => {
  if (a.length > 254 || !EMAIL.test(a)) throw new MailError(`메일 주소를 확인해 주세요: ${a.replace(/[^\x20-\x7e]/g, '?').slice(0, 80)}`)
  return a
}
const addressList = (list: string[]) => list.map(address).join(',\r\n ')

/** 받는 쪽 PC 에 저장될 이름: 맥에서 온 풀어쓴 한글은 모아쓰고, 경로처럼 읽히는 글자는 바꾼다 */
export const fileName = (raw: string) => {
  // eslint-disable-next-line no-control-regex
  const v = raw.normalize('NFC').replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029\u202a-\u202e\u2066-\u2069]/g, '').replace(/[\\/]/g, '_').trim()
  return v || '첨부파일'
}
const pct = (ch: string) => Array.from(enc.encode(ch), b => (/[A-Za-z0-9._~-]/.test(String.fromCharCode(b)) ? String.fromCharCode(b) : '%' + b.toString(16).toUpperCase().padStart(2, '0'))).join('')
/** RFC 2231 파일 이름 — 길면 filename*0* · *1* 로 나눔(한 줄이 길어 메일 서버가 자르는 일을 막음) */
function dispositionName(name: string): string {
  if (name.length <= 60 && /^[A-Za-z0-9 ._()+-]+$/.test(name)) return ` filename="${name}"`
  const rows: string[] = []
  let cur = ''
  for (const ch of name) {
    const p = pct(ch)
    if (cur.length + p.length > 50) { rows.push(cur); cur = '' }
    cur += p
  }
  rows.push(cur)
  return rows.length === 1 ? `\r\n filename*=UTF-8''${rows[0]}` : rows.map((r, i) => `\r\n filename*${i}*=${i ? '' : "UTF-8''"}${r}`).join(';')
}
/** RFC 2231 을 못 읽는 오래된 메일 프로그램은 이 이름을 봄 */
const typeName = (name: string) => (name.length <= 60 && /^[A-Za-z0-9 ._()+-]+$/.test(name) ? name : encodedWords(name))
const mimeType = (m: string) => (/^(?!multipart\/|message\/)[a-z0-9][a-z0-9.+-]*\/[a-z0-9][a-z0-9.+-]*$/i.test(m) && m.length <= 127 ? m.toLowerCase() : 'application/octet-stream')

// ---------------------------------------------------------------- 본문
// eslint-disable-next-line no-control-regex
const lines = (s: string) => s.normalize('NFC').replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g, '')
export const plainBody = (body: string, sign: string) => {
  const s = lines(sign).trim()
  return (lines(body).trimEnd() + (s ? '\n\n' + s : '') + '\n').replace(/\n/g, '\r\n')
}
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
const spaced = (s: string) => esc(s).replace(/\t/g, '    ').replace(/ {2}/g, ' &nbsp;').replace(/^ /, '&nbsp;')
/** https 주소만 누를 수 있게. 뒤에 붙은 문장 부호와 조사('…/a를')는 주소에서 뺀다 */
function linked(line: string): string {
  let out = '', at = 0
  for (const m of line.matchAll(/https:\/\/[^\s<>"'`]+/g)) {
    const url = m[0].replace(/[).,!?;:\]}’”」』…]+$/, '').replace(/(?<=[A-Za-z0-9%=_-])[가-힣]+$/, '').replace(/[).,!?;:\]}]+$/, '')
    let href = ''
    try { href = new URL(url).href } catch { continue }
    out += spaced(line.slice(at, m.index)) + `<a href="${esc(href)}" style="color:#1f5fbf">${esc(url)}</a>`
    at = m.index + url.length
  }
  return out + spaced(line.slice(at))
}
const paragraph = (s: string) => s.split('\n').map(linked).join('<br>\r\n')
export function htmlBody(body: string, sign: string): string {
  const s = lines(sign).trim()
  return '<!doctype html>\r\n<html lang="ko"><head><meta charset="utf-8"></head><body style="margin:0">\r\n'
    + `<div style="font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;font-size:14px;line-height:1.7;color:#222">\r\n${paragraph(lines(body).trimEnd())}\r\n</div>\r\n`
    + (s ? `<div style="margin-top:24px;font-family:'Apple SD Gothic Neo','Malgun Gothic',sans-serif;font-size:13px;line-height:1.6;color:#7a7f88">\r\n${paragraph(s)}\r\n</div>\r\n` : '')
    + '</body></html>\r\n'
}

// ---------------------------------------------------------------- 한 통
/** data 는 base64Lines 로 이미 바꾼 것 — 받자마자 바꾸고 원본 바이트는 놓아 준다 */
export interface MailPart { name: string; mime: string; data: Uint8Array }
export interface MailInput {
  id: string; from: string; name: string; to: string[]; cc: string[]; bcc: string[]
  subject: string; body: string; sign: string; at: number; files: MailPart[]
  /** 답장: 그 대화 마지막 메일의 Message-ID 와 References */
  reply?: { messageId: string; references: string[] } | null
}
export const MSG_ID = /^<[\x21-\x3b\x3d\x3f-\x7e]{1,400}>$/

/** 메일 전체를 바이트 조각으로. 이어 붙이면 그대로 .eml 한 통 */
export function buildMail(m: MailInput): Uint8Array<ArrayBuffer>[] {
  if (!UUID.test(m.id)) throw new MailError('메일 번호가 올바르지 않습니다.')
  if (!m.to.length) throw new MailError('받는 사람을 넣어 주세요.')
  if (!m.body.trim()) throw new MailError('내용을 적어 주세요.')
  const tag = `${m.id.toLowerCase()}_${m.at.toString(36)}`, mixed = `wkly_${tag}`, alt = `wkly_alt_${tag}`
  const reply = m.reply && MSG_ID.test(m.reply.messageId) ? m.reply : null
  // 긴 대화는 처음 하나와 마지막 열다섯 개만(머리말이 끝없이 길어지지 않게)
  const chain = reply ? [...new Set([...reply.references.filter(r => MSG_ID.test(r)), reply.messageId])] : []
  const refs = chain.length > 16 ? [chain[0], ...chain.slice(-15)] : chain
  const from = address(m.from)
  const head = [
    `From: ${encodedWords(headerText(m.name, '보내는 이름'))}\r\n <${from}>`,
    `To: ${addressList(m.to)}`,
    ...(m.cc.length ? [`Cc: ${addressList(m.cc)}`] : []),
    ...(m.bcc.length ? [`Bcc: ${addressList(m.bcc)}`] : []), // 지메일이 받는 사람으로만 쓰고 머리말에서는 지움
    `Subject: ${subjectValue(m.subject)}`,
    `Date: ${new Date(m.at).toUTCString().replace('GMT', '+0000')}`,
    `Message-ID: <wkly.${m.id.toLowerCase().replace(/-/g, '')}.${m.at.toString(36)}@${from.split('@')[1].toLowerCase()}>`,
    ...(reply ? [`In-Reply-To: ${reply.messageId}`, `References: ${refs.join('\r\n ')}`] : []),
    `X-WKLY-Mail: ${m.id.toLowerCase()}`, // '보냈는지 확인'이 보낸 편지함에서 이 번호로 찾음
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed;\r\n boundary="${mixed}"`,
  ]
  const out: Uint8Array<ArrayBuffer>[] = []
  const put = (s: string) => { out.push(enc.encode(s)) }
  const text = (type: string, s: string) => { put(`--${alt}\r\nContent-Type: ${type}; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n`); out.push(base64Lines(enc.encode(s)) as Uint8Array<ArrayBuffer>); put('\r\n') }
  put(head.join('\r\n') + `\r\n\r\n--${mixed}\r\nContent-Type: multipart/alternative;\r\n boundary="${alt}"\r\n\r\n`)
  text('text/plain', plainBody(m.body, m.sign))
  text('text/html', htmlBody(m.body, m.sign))
  put(`--${alt}--\r\n`)
  for (const f of m.files) {
    const name = fileName(f.name)
    put(`\r\n--${mixed}\r\nContent-Type: ${mimeType(f.mime)};\r\n name="${typeName(name)}"\r\nContent-Disposition: attachment;${dispositionName(name)}\r\nContent-Transfer-Encoding: base64\r\n\r\n`)
    out.push(f.data as Uint8Array<ArrayBuffer>)
  }
  put(`\r\n--${mixed}--\r\n`)
  return out
}

// ---------------------------------------------------------------- 받은 머리말 읽기 (답장)
/** 'Kim, "Lee, B" <b@x.com>; c@y.com' → 소문자 주소만. 모양이 틀린 것은 버린다 */
export function addressesIn(value: string | null | undefined): string[] {
  const out: string[] = []
  const v = (value ?? '').replace(/"(?:\\.|[^"\\])*"/g, ' ').replace(/\([^()]*\)/g, ' ')
  for (const piece of v.split(/[,;]/)) {
    const a = (piece.match(/<([^<>]*)>/)?.[1] ?? piece.split(':').pop()!).trim().toLowerCase()
    if (a.length <= 254 && EMAIL.test(a) && !out.includes(a)) out.push(a)
  }
  return out
}
export const replySubject = (s: string) => {
  // eslint-disable-next-line no-control-regex
  const v = s.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]+/g, ' ').trim()
  return (/^(?:re|회신|답장)\s*(?:\[\d+\])?\s*[:\uff1a]/i.test(v) ? v : `Re: ${v}`).trim().slice(0, 200)
}
