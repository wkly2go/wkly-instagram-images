// Pure helpers for reading Naver mail over IMAP into mail_index (no network, no Deno APIs — tested from Node).
// All raw IMAP strings are "binary strings": one char per byte (latin1), decoded to text here.

export type Val = string | null | Val[]

/** latin1 binary string → bytes */
export function bin(s: string): Uint8Array {
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff
  return out
}

const CHARSET_ALIAS: Record<string, string> = {
  'ks_c_5601-1987': 'euc-kr', 'ks_c_5601': 'euc-kr', cp949: 'euc-kr', 'x-windows-949': 'euc-kr', 'windows-949': 'euc-kr',
  'utf8': 'utf-8', 'us-ascii': 'utf-8', ascii: 'utf-8',
}
function decoderFor(charset: string | null | undefined): TextDecoder {
  const c = (charset ?? 'utf-8').trim().toLowerCase().replace(/^"|"$/g, '')
  try { return new TextDecoder(CHARSET_ALIAS[c] ?? c) } catch { return new TextDecoder('utf-8') }
}

/** bytes → text in the given charset; unknown or unlabelled 8-bit text tries UTF-8 first, then EUC-KR */
export function decodeBytes(bytes: Uint8Array, charset?: string | null): string {
  if (charset) return decoderFor(charset).decode(bytes)
  try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes) } catch { return new TextDecoder('euc-kr').decode(bytes) }
}

function qDecode(s: string, underscore: boolean): Uint8Array {
  const out: number[] = []
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (c === '_' && underscore) out.push(0x20)
    else if (c === '=' && /^[0-9A-Fa-f]{2}$/.test(s.slice(i + 1, i + 3))) { out.push(parseInt(s.slice(i + 1, i + 3), 16)); i += 2 }
    else if (c === '=' && s[i + 1] === '\r' && s[i + 2] === '\n') i += 2 // soft line break
    else if (c === '=' && s[i + 1] === '\n') i += 1
    else out.push(s.charCodeAt(i) & 0xff)
  }
  return new Uint8Array(out)
}

export function b64Decode(s: string): Uint8Array {
  let t = s.replace(/[^A-Za-z0-9+/]/g, '')
  const r = t.length % 4 // a partial fetch can cut a base64 body mid-group
  if (r === 1) t = t.slice(0, -1)
  else if (r === 2) t += '=='
  else if (r === 3) t += '='
  const bs = atob(t)
  return bin(bs)
}

/** RFC 2047 encoded words in a header (and raw 8-bit header text) → text */
export function decodeWords(raw: string): string {
  const text = /[\x80-\xff]/.test(raw) ? decodeBytes(bin(raw)) : raw
  return text
    .replace(/(=\?[^?]+\?[BbQq]\?[^?]*\?=)\s+(?==\?[^?]+\?[BbQq]\?[^?]*\?=)/g, '$1')
    .replace(/=\?([^?]+)\?([BbQq])\?([^?]*)\?=/g, (_m, cs: string, enc: string, data: string) => {
      try {
        const bytes = enc.toUpperCase() === 'B' ? b64Decode(data) : qDecode(data, true)
        return decoderFor(cs.split('*')[0]).decode(bytes)
      } catch { return data }
    })
}

/** header block → lower-case name → first value (unfolded, still raw) */
export function parseHeaders(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  const lines = raw.replace(/\r\n/g, '\n').replace(/\n[ \t]+/g, ' ').split('\n')
  for (const l of lines) {
    const i = l.indexOf(':')
    if (i <= 0) continue
    const k = l.slice(0, i).trim().toLowerCase()
    if (!(k in out)) out[k] = l.slice(i + 1).trim()
  }
  return out
}

/** first address in a header value → name + email (email lower-cased) */
export function parseAddress(value: string | undefined | null): { name: string | null; email: string | null } {
  if (!value) return { name: null, email: null }
  const v = decodeWords(value)
  const m = v.match(/^\s*(?:"?([^"<]*?)"?\s*)?<([^>]+)>/)
  if (m) return { name: (m[1] ?? '').trim() || null, email: m[2].trim().toLowerCase() }
  const e = v.match(/[^\s<>,;"]+@[^\s<>,;"]+/)
  return { name: null, email: e ? e[0].toLowerCase() : null }
}

const MONTHS: Record<string, number> = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 }
/** IMAP INTERNALDATE "30-Nov-2026 22:00:00 +0900" → ISO (UTC) */
export function internalDate(s: string | null | undefined): string | null {
  const m = (s ?? '').trim().match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4}) (\d{2}):(\d{2}):(\d{2}) ([+-])(\d{2})(\d{2})$/)
  if (!m) return null
  const mon = MONTHS[m[2].toLowerCase()]
  if (mon == null) return null
  const off = (Number(m[8]) * 60 + Number(m[9])) * (m[7] === '-' ? -1 : 1)
  const t = Date.UTC(Number(m[3]), mon, Number(m[1]), Number(m[4]), Number(m[5]), Number(m[6])) - off * 60_000
  return new Date(t).toISOString()
}

/** IMAP SEARCH date "1-Jan-2025" from YYYY-MM-DD */
export function imapDate(ymd: string): string {
  const [y, m, d] = ymd.split('-').map(Number)
  const mon = Object.keys(MONTHS)[m - 1]
  return `${d}-${mon[0].toUpperCase()}${mon.slice(1)}-${y}`
}

/** FNV-1a 64-bit → base36 (stable, synchronous; ids only need to be unique per mailbox) */
export function hashId(s: string): string {
  let h = 0xcbf29ce484222325n
  const p = 0x100000001b3n
  for (let i = 0; i < s.length; i++) { h ^= BigInt(s.charCodeAt(i)); h = (h * p) & 0xffffffffffffffffn }
  return h.toString(36)
}

const ids = (v: string | undefined) => (v ?? '').match(/<[^<>\s]+>/g) ?? []
/** mail id: Message-ID based so a mail moved between folders is not stored twice */
export function mailId(h: Record<string, string>, fallback: string): string {
  const mid = ids(h['message-id'])[0]
  return 'naver:' + hashId(mid ?? fallback)
}
/** conversation id: the first References id (root), else In-Reply-To, else own Message-ID */
export function threadId(h: Record<string, string>, fallback: string): string {
  const root = ids(h['references'])[0] ?? ids(h['in-reply-to'])[0] ?? ids(h['message-id'])[0]
  return 'naver-' + hashId(root ?? fallback)
}

// ---------- BODYSTRUCTURE ----------
export interface Part { path: string; type: string; subtype: string; charset: string | null; encoding: string; name: string | null; attachment: boolean }

const up = (v: Val) => (typeof v === 'string' ? v.toUpperCase() : '')
function pairs(v: Val): Record<string, string> {
  const out: Record<string, string> = {}
  if (!Array.isArray(v)) return out
  for (let i = 0; i + 1 < v.length; i += 2) if (typeof v[i] === 'string' && typeof v[i + 1] === 'string') out[(v[i] as string).toLowerCase()] = v[i + 1] as string
  return out
}
/** RFC 2231 (filename*=utf-8''%EC…, continuations filename*0*=…) or RFC 2047 file name */
export function paramName(p: Record<string, string>, base: string): string | null {
  if (p[base]) return decodeWords(p[base])
  const star = p[`${base}*`]
  const parts: string[] = []
  if (star) parts.push(star)
  else for (let i = 0; i < 50; i++) { const s = p[`${base}*${i}*`] ?? p[`${base}*${i}`]; if (s == null) break; parts.push(s) }
  if (!parts.length) return null
  let joined = parts.join('')
  let charset = 'utf-8'
  const m = joined.match(/^([^']*)'[^']*'(.*)$/)
  if (m) { charset = m[1] || 'utf-8'; joined = m[2] }
  try { return decoderFor(charset).decode(bin(joined.replace(/%([0-9A-Fa-f]{2})/g, (_x, h: string) => String.fromCharCode(parseInt(h, 16))))) } catch { return joined }
}

/** flatten a BODYSTRUCTURE into leaf parts with IMAP part numbers */
export function walkStructure(node: Val, path = ''): Part[] {
  if (!Array.isArray(node)) return []
  if (Array.isArray(node[0])) {
    const out: Part[] = []
    let i = 0
    for (; i < node.length && Array.isArray(node[i]); i++) out.push(...walkStructure(node[i], path ? `${path}.${i + 1}` : String(i + 1)))
    return out
  }
  const type = up(node[0]).toLowerCase()
  const subtype = up(node[1]).toLowerCase()
  const params = pairs(node[2])
  const encoding = up(node[5]).toLowerCase() || '7bit'
  let disp: { kind: string; params: Record<string, string> } | null = null
  for (let i = 7; i < node.length; i++) {
    const x = node[i]
    if (Array.isArray(x) && typeof x[0] === 'string' && /^(attachment|inline)$/i.test(x[0])) { disp = { kind: x[0].toLowerCase(), params: pairs(x[1] ?? null) }; break }
  }
  const name = (disp && paramName(disp.params, 'filename')) ?? paramName(params, 'name')
  const isText = type === 'text' && (subtype === 'plain' || subtype === 'html')
  const attachment = disp?.kind === 'attachment' || (!isText && type !== 'multipart' && !!name) || (isText && !!name && disp?.kind === 'attachment')
  return [{ path: path || '1', type, subtype, charset: params.charset ?? null, encoding, name, attachment }]
}

/** the part to read for the preview: text/plain first, else text/html, never an attachment */
export function previewPart(parts: Part[]): Part | null {
  const body = parts.filter(p => p.type === 'text' && !p.attachment)
  return body.find(p => p.subtype === 'plain') ?? body.find(p => p.subtype === 'html') ?? null
}

const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", '#39': "'" }
/** raw (partially fetched) body bytes → short plain preview like Gmail's snippet */
export function snippet(raw: string, part: Pick<Part, 'encoding' | 'charset' | 'subtype'>, max = 200): string {
  let bytes: Uint8Array
  try {
    bytes = part.encoding === 'base64' ? b64Decode(raw) : part.encoding === 'quoted-printable' ? qDecode(raw, false) : bin(raw)
  } catch { return '' }
  let t = decodeBytes(bytes, part.charset)
  if (part.subtype === 'html') {
    t = t.replace(/<(style|script|head)[\s\S]*?(<\/\1>|$)/gi, ' ').replace(/<br\s*\/?>|<\/p>|<\/div>/gi, ' ').replace(/<[^>]*>?/g, ' ')
      .replace(/&(#?\w+);/g, (m, e: string) => ENTITIES[e.toLowerCase()] ?? (/^#\d+$/.test(e) ? String.fromCodePoint(Number(e.slice(1))) : m))
  }
  t = t.replace(/�/g, '').replace(/\s+/g, ' ').trim()
  return t.length > max ? t.slice(0, max) : t
}

/** DB 가 받지 않는 글자 지우기: 빈 글자(NUL)와 반으로 잘린 이모지 — 하나만 있어도 그 묶음(40통)이 통째로 거절됨 (2027-01-01) */
export function cleanText(s: string): string {
  return s.replace(/\u0000/g, '').replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
}
export function cleanRow<T>(v: T): T {
  if (typeof v === 'string') return cleanText(v) as T
  return Array.isArray(v) ? v.map(cleanRow) as T : v
}

/** IMAP modified UTF-7 mailbox name → text (for display only; commands keep the raw name) */
export function mailboxName(raw: string): string {
  return raw.replace(/&([^-]*)-/g, (_m, s: string) => {
    if (s === '') return '&'
    const b = atob(s.replace(/,/g, '/') + '==='.slice((s.length + 3) % 4))
    let out = ''
    for (let i = 0; i + 1 < b.length; i += 2) out += String.fromCharCode((b.charCodeAt(i) << 8) | b.charCodeAt(i + 1))
    return out
  })
}

/** folders never worth importing (trash, spam, drafts) by IMAP special-use flag or name */
export function skipFolder(flags: string[], raw: string): boolean {
  const f = flags.map(x => x.toLowerCase())
  if (f.some(x => ['\\trash', '\\junk', '\\drafts', '\\noselect', '\\nonexistent', '\\all'].includes(x))) return true
  // 묶음 메일함 안의 휴지통('회사/Deleted Items')도 — 맨 끝 이름으로 봄
  return /^(deleted (messages|items)|trash|junk|spam|drafts|휴지통|스팸메일함|스팸|임시보관함|임시 ?저장)$/i.test((mailboxName(raw).split('/').pop() ?? '').trim())
}
export function isSentFolder(flags: string[], raw: string): boolean {
  return flags.some(x => x.toLowerCase() === '\\sent') || /^(sent( messages)?|보낸 ?메일함)$/i.test(mailboxName(raw).trim())
}

/** a FETCH item list → map of upper-case key → value (BODY[...] keys keep their section text) */
export function fetchMap(list: Val): Record<string, Val> {
  const out: Record<string, Val> = {}
  if (!Array.isArray(list)) return out
  for (let i = 0; i + 1 < list.length; i += 2) if (typeof list[i] === 'string') out[(list[i] as string).toUpperCase().replace(/\.PEEK/, '')] = list[i + 1]
  return out
}
