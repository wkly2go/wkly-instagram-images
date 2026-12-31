// 인트라넷에서 메일 보내기 — 차례와 판단 (2026-12-31 · 묶음 5)
//  바깥(구글 · DB)은 모두 deps 로 받는다: 시험이 가짜 fetch 로 '한 번만 보내는지'를 확인하고, 시험에서 진짜 메일이 나갈 길이 없다
//
//  꼭 지킬 것
//  1. 사람이 화면에서 '보내기'를 누른 것만. 예약 · 트리거 · 에이전트 · 서비스 열쇠로 부르는 길을 만들지 말 것 (identify)
//  2. 지메일에 보내는 POST 는 한 번뿐. 답을 못 받으면 '확인 필요'로 두고 다시 보내지 않는다
//  3. 자리 잡기(mail_send_take)가 먼저 — 두 번 눌러도 한 번만 지나간다. 자리 잡기가 거절하면 구글을 부르지 않는다
//  4. 첨부는 화면에서 본 그 판(고친 때)일 때만. 드라이브 원본은 읽기만 한다
import { addressesIn, base64Lines, buildMail, fileName, MailError, MSG_ID, replySubject, senderName, type MailPart } from './mime.ts'

type Json = Record<string, unknown>
type Rpc = { data: unknown; error: { message: string } | null }
export interface OutFile { src: 'drive' | 'company'; id: string; name: string; size: number | null; mime: string | null; modified_at: string | null }
export interface OutRow {
  id: string; author_id: string; company: string; to_addrs: string[]; cc_addrs: string[]; bcc_addrs: string[]
  subject: string; body: string; sign: string; files: OutFile[]; reply_mail: string | null
  status: string; error?: string | null; asked_at: string | null; gmail_id?: string | null
  /** 이번 시도의 번호 · 결과를 적을 때 돌려줌 */
  attempt?: string | null
  /** 보내기를 누른 때의 회사 계정 */
  from_addr?: string | null
  /** mail_send_take 만 줌 · 네이버에서 온 메일이면 thread_id 가 null (새 대화로 나감) */
  reply?: { thread_id: string | null } | null
}
export interface MailRow { id: string; thread_id: string; from_addr: string | null; to_addr: string | null; subject: string | null; labels: string[] | null }
export interface Person { id: string; name: string | null; active: boolean; is_agent: boolean | null; role: string | null }
export interface CompanyDoc { file_path: string; admin_only: boolean; updated_at: string }
export interface Deps {
  fetch: typeof fetch
  now(): number
  wait(ms: number): Promise<void>
  /** 로그인 표의 주인. 표가 거짓이거나 끝났으면 null */
  user(token: string): Promise<string | null>
  person(id: string): Promise<Person | null>
  /** 서버 권한으로 부르는 DB 함수 (mail_send_take · mail_send_done) */
  rpc(name: string, args: Json): Promise<Rpc>
  google(): Promise<{ clientId: string; clientSecret: string; refreshToken: string } | null>
  /** app_settings google_drive_account 의 메일 주소 */
  account(): Promise<string | null>
  outbox(id: string): Promise<OutRow | null>
  mail(id: string): Promise<MailRow | null>
  companyDoc(id: string): Promise<CompanyDoc | null>
  /** 회사 자료 보관함의 짧은 받기 주소 */
  companyUrl(path: string): Promise<string>
  /** 이 가운데 우리 쪽 주소 */
  own(addrs: string[]): Promise<string[]>
}
export interface Reply { status: number; body: Json }

/** 화면에 그대로 보여 줄 수 있는 말 */
export class Told extends Error { status: number; constructor(message: string, status = 400) { super(message); this.status = status } }

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const GMAIL_ID = /^[a-f0-9]{1,32}$/i
export const MAX_BYTES = 18 * 1024 * 1024
const PREP_MS = 75_000, POST_MS = 55_000 // 둘을 더해도 함수 제한 시간(150초) 안
const STUCK_MS = 120_000, GIVE_UP_MS = 600_000
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me'
const DRIVE = 'https://www.googleapis.com/drive/v3/files'
const SEND_SCOPES = ['https://mail.google.com/', 'https://www.googleapis.com/auth/gmail.send', 'https://www.googleapis.com/auth/gmail.compose', 'https://www.googleapis.com/auth/gmail.modify']
const RECONNECT = "드라이브 설정에서 '다시 연결'을 눌러 지메일 보내기를 허용해 주세요."

// ---------------------------------------------------------------- 누가 눌렀나
/** 로그인한 사람 팀원만. 서비스 · 공개 열쇠와 에이전트 계정은 거절 */
export async function identify(authorization: string | null, d: Deps): Promise<Person> {
  const token = authorization?.match(/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/)?.[1]
  let claim: { role?: unknown; sub?: unknown } = {}
  try { claim = JSON.parse(atob(token!.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) ?? {} } catch { throw new Told('로그인이 필요합니다.', 401) }
  if (claim.role !== 'authenticated' || typeof claim.sub !== 'string' || !UUID.test(claim.sub)) throw new Told('로그인한 팀원만 쓸 수 있습니다.', 403)
  const id = await d.user(token!)
  if (!id || id !== claim.sub) throw new Told('로그인이 끝났습니다. 다시 로그인해 주세요.', 401)
  const p = await d.person(id)
  if (!p || p.id !== id || p.active !== true || p.is_agent !== false) throw new Told('팀원만 메일을 보낼 수 있습니다.', 403)
  return p
}

// ---------------------------------------------------------------- 구글
async function token(d: Deps, signal: AbortSignal): Promise<{ access: string; scopes: string[] }> {
  const g = await d.google()
  if (!g) throw new Told('회사 구글 계정이 아직 연결되지 않았습니다.')
  const r = await d.fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', signal, redirect: 'error', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: g.clientId, client_secret: g.clientSecret, refresh_token: g.refreshToken, grant_type: 'refresh_token' }),
  })
  const b = (await r.json().catch(() => ({}))) as { access_token?: unknown; scope?: unknown }
  if (!r.ok || typeof b.access_token !== 'string' || !/^[\x21-\x7e]+$/.test(b.access_token)) throw new Told("구글 연결이 끝났습니다. 드라이브 설정에서 '다시 연결'을 눌러 주세요.")
  return { access: b.access_token, scopes: typeof b.scope === 'string' ? b.scope.split(/\s+/) : [] }
}
/** 403 인데 권한이 아니라 잠깐의 사용량 제한인 것 (메일 가져오기와 같은 계정을 나눠 씀) */
const BUSY = /rateLimitExceeded|quotaExceeded|dailyLimitExceeded/i
const WAIT = '지메일이 잠시 막았습니다(사용량 한도). 조금 뒤 다시 보내 주세요.'
class Http extends Error { code: number; busy: boolean; constructor(code: number, busy = false) { super('google ' + code); this.code = code; this.busy = busy } }
async function get<T>(d: Deps, access: string, url: string, signal: AbortSignal): Promise<T> {
  const r = await d.fetch(url, { signal, headers: { Authorization: `Bearer ${access}` } })
  if (!r.ok) throw new Http(r.status, r.status === 429 || (r.status === 403 && BUSY.test(await r.text().catch(() => ''))))
  return (await r.json()) as T
}
interface Head { id?: string; threadId?: string; labelIds?: string[]; payload?: { headers?: { name: string; value: string }[] } }
const head = (m: Head, n: string) => m.payload?.headers?.find(h => h.name.toLowerCase() === n)?.value ?? null
const wanted = (names: string[]) => names.map(n => 'metadataHeaders=' + encodeURIComponent(n)).join('&')

// ---------------------------------------------------------------- 첨부 받기
/** 받으면서 센다: 적힌 크기를 믿지 않고, 넘는 순간 멈춘다 */
async function readCapped(r: Response, left: number): Promise<Uint8Array<ArrayBuffer>> {
  const big = () => new Told('첨부가 모두 18MB를 넘습니다. 큰 파일은 지메일이나 외부 협업방으로 보내 주세요.')
  if (Number(r.headers.get('content-length') ?? 0) > left) { await r.body?.cancel().catch(() => undefined); throw big() }
  const parts: Uint8Array[] = []
  let size = 0
  const reader = r.body?.getReader()
  while (reader) {
    const { done, value } = await reader.read()
    if (done) break
    size += value.byteLength
    if (size > left) { await reader.cancel().catch(() => undefined); throw big() }
    parts.push(value)
  }
  const out = new Uint8Array(size)
  let o = 0
  for (const p of parts) { out.set(p, o); o += p.byteLength }
  return out
}
const short = (name: string) => { const n = fileName(name); return n.length > 40 ? n.slice(0, 39) + '…' : n }
const sameTime = (a: string | null | undefined, b: string | null | undefined) => { const x = Date.parse(a ?? ''), y = Date.parse(b ?? ''); return Number.isFinite(x) && x === y }
const hex = async (b: Uint8Array<ArrayBuffer>) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', b)), x => x.toString(16).padStart(2, '0')).join('')
interface Meta { mimeType?: string; size?: string; modifiedTime?: string; trashed?: boolean; sha256Checksum?: string }

async function fetchFile(d: Deps, access: string, f: OutFile, left: number, signal: AbortSignal): Promise<{ part: MailPart; size: number }> {
  const changed = () => new Told(`첨부 파일 '${short(f.name)}'이 그 사이 바뀌었습니다. 몇 분 뒤 첨부를 다시 넣어 주세요.`)
  const lost = () => new Told(`첨부 파일 '${short(f.name)}'을 찾지 못했습니다. 첨부를 빼고 다시 넣어 주세요.`)
  const failed = () => new Told(`첨부 파일 '${short(f.name)}'을 받지 못했습니다. 잠시 뒤 다시 보내 주세요.`)
  let bytes: Uint8Array<ArrayBuffer>, name = f.name, mime = f.mime ?? ''
  if (f.src === 'company') {
    const c = UUID.test(f.id) ? await d.companyDoc(f.id) : null
    if (!c || c.admin_only !== false || !c.file_path.startsWith('team/')) throw lost()
    if (!sameTime(c.updated_at, f.modified_at)) throw changed()
    const r = await d.fetch(await d.companyUrl(c.file_path), { signal })
    if (!r.ok) throw r.status === 404 || r.status === 400 ? lost() : failed()
    bytes = await readCapped(r, left)
  } else if (f.src === 'drive') {
    if (!/^[A-Za-z0-9_-]{10,}$/.test(f.id)) throw lost()
    const url = `${DRIVE}/${encodeURIComponent(f.id)}`, meta = () => get<Meta>(d, access, `${url}?fields=id,mimeType,size,modifiedTime,trashed,sha256Checksum&supportsAllDrives=true`, signal)
      .catch(e => { throw e instanceof Http ? (e.code === 404 ? lost() : failed()) : e })
    const m = await meta()
    if (m.trashed) throw lost()
    if (!sameTime(m.modifiedTime, f.modified_at)) throw changed()
    if (Number(m.size ?? 0) > left) throw new Told('첨부가 모두 18MB를 넘습니다. 큰 파일은 지메일이나 외부 협업방으로 보내 주세요.')
    // 구글 문서 · 시트 · 슬라이드는 파일이 따로 없어 PDF 로 바꿔 붙인다
    const native = (m.mimeType ?? '').startsWith('application/vnd.google-apps.')
    if (native && !/\.(document|spreadsheet|presentation|drawing)$/.test(m.mimeType!)) throw new Told(`'${short(f.name)}'은 메일에 붙일 수 없는 자료입니다. 첨부를 빼 주세요.`)
    const r = await d.fetch(native ? `${url}/export?mimeType=application%2Fpdf` : `${url}?alt=media&supportsAllDrives=true`, { signal, headers: { Authorization: `Bearer ${access}` } })
    // 구글은 바꾼 PDF 가 10MB 를 넘으면 403 을 준다 — 다시 눌러도 같으니 할 일을 말한다
    if (native && r.status === 403 && /exportSizeLimitExceeded/.test(await r.text().catch(() => ''))) throw new Told(`'${short(f.name)}'은 PDF 로 바꾸기에는 너무 큰 문서입니다. 드라이브에서 PDF 로 받아 프로젝트 폴더에 올린 뒤 그 파일을 붙여 주세요.`)
    if (!r.ok) throw r.status === 404 ? lost() : failed()
    bytes = await readCapped(r, left)
    if (native) {
      name = /\.pdf$/i.test(name) ? name : name + '.pdf'; mime = 'application/pdf'
      if (!sameTime((await meta()).modifiedTime, f.modified_at)) throw changed()
    } else {
      mime = m.mimeType ?? mime
      // 정보를 읽은 뒤 받는 사이에 바뀐 것까지 잡는다
      if (m.sha256Checksum ? (await hex(bytes)) !== m.sha256Checksum.toLowerCase() : m.size != null && Number(m.size) !== bytes.length) throw changed()
    }
  } else throw lost()
  return { part: { name, mime, data: base64Lines(bytes) }, size: bytes.length }
}

// ---------------------------------------------------------------- 보내기
type Outcome = 'sent' | 'rejected' | 'unknown'
const STATUS: Record<Outcome, string> = { sent: '보냄', rejected: '보내지 못함', unknown: '확인 필요' }
const UNKNOWN = "지메일의 답을 받지 못했습니다. '보냈는지 확인'을 눌러 주세요. 다시 보내지 마세요."

/** 결과 적기 → 적힌 뒤의 상태 (못 적었으면 null). attempt 가 지금 시도가 아니면 DB 가 상태를 바꾸지 않고 지금 것을 알려 줌 */
async function done(d: Deps, id: string, attempt: string | null, outcome: Outcome, gmail: string | null, thread: string | null, error: string | null): Promise<string | null> {
  for (let turn = 0; turn < 3; turn++) {
    if (turn) await d.wait(turn * 700)
    try {
      const r = await d.rpc('mail_send_done', { p_id: id, p_outcome: outcome, p_gmail: gmail, p_thread: thread, p_error: error, p_attempt: attempt })
      if (!r.error) { const s = (r.data as { status?: unknown } | null)?.status; return typeof s === 'string' ? s : STATUS[outcome] }
    } catch { /* 다시 */ }
  }
  return null
}
const list = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** 지메일이 분명히 거절한 것인지. 여기 없는 답은 모두 '모름' */
function refusal(status: number, body: string): string | null {
  if (![400, 401, 403, 404, 413, 422, 429].includes(status)) return null
  let e: { message?: unknown; status?: unknown } | null = null
  try { e = JSON.parse(body)?.error } catch { return null }
  if (!e || typeof e !== 'object') return null
  if (status === 429 || (status === 403 && BUSY.test(body))) return WAIT
  if (status === 413) return '메일이 너무 커서 지메일이 받지 않았습니다. 첨부를 줄여 주세요.'
  if (status === 401 || status === 403) return '지메일이 보내기를 허용하지 않았습니다. ' + RECONNECT
  if (/recipient|\bto header|\bcc header|invalid to|address/i.test(String(e.message ?? ''))) return '지메일이 받는 주소를 받아들이지 않았습니다. 주소를 확인해 주세요.'
  return '지메일이 메일을 받아들이지 않았습니다. 내용과 첨부를 확인해 주세요.'
}

export async function send(b: Json, me: Person, d: Deps): Promise<Reply> {
  if (typeof b.id !== 'string' || !UUID.test(b.id) || !Number.isInteger(b.rev)) throw new Told('메일을 다시 열어 주세요.')
  const id = b.id.toLowerCase()
  const shown = typeof b.from === 'string' ? b.from.trim().toLowerCase() : ''
  const taken = await d.rpc('mail_send_take', { p_user: me.id, p_id: id, p_rev: b.rev, p_seen: list(b.seen).slice(0, 200) })
  // 거절이면 구글을 부르지 않는다. 다른 창이 보내는 중일 수 있어 여기서 상태를 건드리지 않는다
  if (taken.error) throw new Told(/[가-힣]/.test(taken.error.message) ? taken.error.message : '지금은 보낼 수 없습니다. 잠시 뒤 다시 눌러 주세요.', 409)

  let access = '', upload: Blob, kind = ''
  const attempt = (taken.data as OutRow | null)?.attempt ?? null
  const prep = AbortSignal.timeout(PREP_MS)
  try {
    const row = taken.data as OutRow | null
    if (!row || row.id?.toLowerCase() !== id || row.author_id !== me.id) throw new Told('메일을 읽지 못했습니다. 다시 열어 주세요.')
    const t = await token(d, prep)
    access = t.access
    if (!t.scopes.some(s => SEND_SCOPES.includes(s))) throw new Told('지메일 보내기 권한이 없습니다. ' + RECONNECT)
    const [want, profile] = await Promise.all([d.account(), get<{ emailAddress?: string }>(d, access, `${GMAIL}/profile`, prep)])
    const from = want?.trim().toLowerCase()
    if (!from || profile.emailAddress?.trim().toLowerCase() !== from) throw new Told('연결된 구글 계정이 회사 계정과 다릅니다. 드라이브 설정을 확인해 주세요.')
    // 화면이 보여 준 보내는 주소와 정말 나가는 주소가 같아야 함 (본 것 = 나가는 것)
    if (shown !== from) throw new Told('회사 메일 계정이 화면에 보인 주소와 달라 보내지 않았습니다. 드라이브 설정의 구글 계정을 확인해 주세요.')

    // 답장이면 같은 대화로: 그 대화의 마지막 메일을 가리킨다
    let threadId: string | null = null, reply: { messageId: string; references: string[] } | null = null
    const talk = row.reply?.thread_id
    if (talk && GMAIL_ID.test(talk)) {
      const th = await get<{ messages?: Head[] }>(d, access, `${GMAIL}/threads/${talk}?format=metadata&${wanted(['Message-ID', 'References'])}`, prep)
        .catch(e => { if (e instanceof Http && e.code === 404) return null; throw e }) // 지메일에서 지운 대화면 새 대화로
      const last = th?.messages?.filter(x => !x.labelIds?.some(l => l === 'DRAFT' || l === 'TRASH' || l === 'SPAM')).at(-1)
      if (last) {
        threadId = talk
        const mid = head(last, 'message-id')?.trim() ?? ''
        if (MSG_ID.test(mid)) reply = { messageId: mid, references: head(last, 'references')?.match(/<[^<>\s]+>/g) ?? [] }
      }
    }
    const files: MailPart[] = []
    let used = 0
    for (const f of Array.isArray(row.files) ? row.files : []) { // 하나씩: 여럿을 한꺼번에 메모리에 두지 않게
      const got = await fetchFile(d, access, f, MAX_BYTES - used, prep)
      used += got.size
      files.push(got.part)
    }
    const at = d.now()
    const mail = buildMail({ id, from, name: senderName(row.company, me.name ?? ''), to: list(row.to_addrs), cc: list(row.cc_addrs), bcc: list(row.bcc_addrs), subject: row.subject, body: row.body, sign: row.sign ?? '', at, files, reply })
    const edge = `wkly_up_${crypto.randomUUID()}`
    kind = `multipart/related; boundary="${edge}"`
    upload = new Blob([`--${edge}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(threadId ? { threadId } : {})}\r\n--${edge}\r\nContent-Type: message/rfc822\r\n\r\n`, ...mail, `\r\n--${edge}--\r\n`])
    if (prep.aborted) throw new Told('준비가 오래 걸려 보내지 않았습니다. 첨부를 줄이고 다시 보내 주세요.')
  } catch (e) {
    // 아직 아무것도 나가지 않음 — 분명히 '보내지 못함'
    const why = e instanceof Told || e instanceof MailError ? e.message
      : prep.aborted ? '준비가 오래 걸려 보내지 않았습니다. 첨부를 줄이고 다시 보내 주세요.'
      : e instanceof Http && e.busy ? WAIT
      : e instanceof Http && e.code === 403 ? '지메일을 읽을 권한이 없습니다. ' + RECONNECT
      : '메일을 준비하지 못해 보내지 않았습니다. 잠시 뒤 다시 보내 주세요.'
    const now = await done(d, id, attempt, 'rejected', null, null, why)
    return now
      ? { status: 200, body: { status: now, error: why } }
      : { status: 200, body: { status: STATUS.unknown, error: `${why} 기록이 늦어 10분 뒤 '보냈는지 확인'을 눌러 주세요.` } }
  }

  // ===== 여기부터 되돌릴 수 없음. 이 fetch 를 반복문 · 다시 시도 안에 넣지 말 것 =====
  let outcome: Outcome = 'unknown', gmail: string | null = null, thread: string | null = null, why: string | null = UNKNOWN
  try {
    const r = await d.fetch('https://gmail.googleapis.com/upload/gmail/v1/users/me/messages/send?uploadType=multipart', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(POST_MS), headers: { Authorization: `Bearer ${access}`, 'Content-Type': kind }, body: upload,
    })
    const text = await r.text()
    if (r.ok) {
      const got = JSON.parse(text) as { id?: unknown; threadId?: unknown } | null
      if (typeof got?.id === 'string' && GMAIL_ID.test(got.id)) {
        outcome = 'sent'; why = null; gmail = got.id
        thread = typeof got.threadId === 'string' && GMAIL_ID.test(got.threadId) ? got.threadId : null
      }
    } else {
      const no = refusal(r.status, text)
      if (no) { outcome = 'rejected'; why = no }
    }
  } catch { /* 끊김 · 시간 넘김 · 읽을 수 없는 답 = 모름 */ }
  const now = await done(d, id, attempt, outcome, gmail, thread, why)
  if (!now) {
    return { status: 200, body: { status: STATUS.unknown, error: outcome === 'sent' ? "메일은 나갔지만 기록하지 못했습니다. '보냈는지 확인'을 눌러 주세요. 다시 보내지 마세요." : UNKNOWN, ...(gmail ? { gmail_id: gmail } : {}) } }
  }
  return { status: 200, body: { status: now, ...(why ? { error: why } : {}), ...(gmail ? { gmail_id: gmail, thread_id: thread } : {}) } }
}

// ---------------------------------------------------------------- 보냈는지 확인
export async function check(b: Json, me: Person, d: Deps): Promise<Reply> {
  if (typeof b.id !== 'string' || !UUID.test(b.id)) throw new Told('메일을 다시 열어 주세요.')
  const id = b.id.toLowerCase(), row = await d.outbox(id)
  if (!row || (row.author_id !== me.id && me.role !== 'admin')) throw new Told('메일을 찾지 못했습니다.', 404)
  const now = d.now(), asked = Date.parse(row.asked_at ?? ''), still = (error: string): Reply => ({ status: 200, body: { status: row.status, error } })
  if (row.status !== '확인 필요' && row.status !== '보내는 중') return { status: 200, body: { status: row.status, ...(row.error ? { error: row.error } : {}), ...(row.gmail_id ? { gmail_id: row.gmail_id } : {}) } }
  if (!Number.isFinite(asked)) return still('보낸 때를 알 수 없습니다. 지메일 보낸편지함에서 확인해 주세요.')
  if (row.status === '보내는 중' && now - asked < STUCK_MS) return still('아직 보내는 중입니다.')

  let hit: Head | null = null, whole = false, box: string | undefined
  try {
    const signal = AbortSignal.timeout(PREP_MS), { access } = await token(d, signal)
    box = (await get<{ emailAddress?: string }>(d, access, `${GMAIL}/profile`, signal)).emailAddress?.trim().toLowerCase()
    const sec = (ms: number) => Math.floor(ms / 1000)
    let page = ''
    for (let n = 0; n < 5 && !hit && !whole; n++) {
      // 보낸 뒤 휴지통에 넣은 것도 '보낸 것' — 빼면 안 보냈다고 잘못 말하고 두 번 보내게 됨
      const l = await get<{ messages?: { id: string }[]; nextPageToken?: string }>(d, access, `${GMAIL}/messages?${new URLSearchParams({ q: `in:sent after:${sec(asked - 120_000)} before:${sec(asked + 3_600_000)}`, includeSpamTrash: 'true', maxResults: '100', ...(page ? { pageToken: page } : {}) })}`, signal)
      const ids = (l.messages ?? []).map(m => m.id).filter(x => GMAIL_ID.test(x))
      for (let i = 0; i < ids.length && !hit; i += 8) {
        const got = await Promise.all(ids.slice(i, i + 8).map(x => get<Head>(d, access, `${GMAIL}/messages/${x}?format=metadata&${wanted(['X-WKLY-Mail'])}`, signal).catch(e => { if (e instanceof Http && e.code === 404) return null; throw e })))
        hit = got.find(m => m && head(m, 'x-wkly-mail')?.trim().toLowerCase() === id) ?? null
      }
      page = l.nextPageToken ?? ''
      whole = !page
    }
  } catch { return still('지메일을 읽지 못했습니다. 잠시 뒤 다시 확인해 주세요.') }

  if (hit?.id) {
    const saved = await done(d, id, row.attempt ?? null, 'sent', hit.id, hit.threadId ?? null, null)
    return saved ? { status: 200, body: { status: STATUS.sent, gmail_id: hit.id, thread_id: hit.threadId ?? null } } : still('메일은 나갔지만 기록하지 못했습니다. 잠시 뒤 다시 확인해 주세요. 다시 보내지 마세요.')
  }
  // 그사이 다른 구글 계정이 연결됐으면 그 메일함에 없는 것은 '안 나감'이 아님
  const from = row.from_addr?.trim().toLowerCase()
  if (!from || box !== from) return still(from ? `보낼 때의 메일 계정(${from})이 지금 연결되어 있지 않아 확인하지 못했습니다. 그 계정의 보낸편지함을 봐 주세요.` : '어느 계정으로 보냈는지 알 수 없습니다. 지메일 보낸편지함에서 확인해 주세요.')
  // 지메일 목록은 조금 늦게 올라온다. 끝까지 다 봤고 10분이 지났을 때만 '안 나감'으로
  if (!whole || now - asked <= GIVE_UP_MS) return still('아직 확인 중입니다.')
  const why = '보내지지 않았습니다. 다시 보내 주세요.'
  const after = await done(d, id, row.attempt ?? null, 'rejected', null, null, why)
  return after ? { status: 200, body: { status: after, ...(after === STATUS.rejected ? { error: why } : {}) } } : still('확인한 것을 기록하지 못했습니다. 잠시 뒤 다시 눌러 주세요.')
}

// ---------------------------------------------------------------- 답장할 사람
export async function replyTo(b: Json, d: Deps): Promise<Reply> {
  if (typeof b.mail_id !== 'string' || !b.mail_id || b.mail_id.length > 200) throw new Told('답장할 메일을 다시 골라 주세요.')
  const m = await d.mail(b.mail_id)
  if (!m) throw new Told('답장할 메일을 찾지 못했습니다.', 404)
  let from = addressesIn(m.from_addr), to = addressesIn(m.to_addr), cc: string[] = [], subject = m.subject ?? ''
  // 네이버 메일은 회사 지메일에 없어 적어 둔 것만 쓴다
  if (!m.thread_id.startsWith('naver-') && GMAIL_ID.test(m.id)) {
    try {
      const signal = AbortSignal.timeout(20_000), { access } = await token(d, signal)
      const g = await get<Head>(d, access, `${GMAIL}/messages/${m.id}?format=metadata&${wanted(['From', 'Reply-To', 'To', 'Cc', 'Subject'])}`, signal)
      from = addressesIn(head(g, 'from')); to = addressesIn(head(g, 'to')); cc = addressesIn(head(g, 'cc'))
      const s = head(g, 'subject'), back = addressesIn(head(g, 'reply-to'))
      if (s && !s.includes('=?')) subject = s
      if (back.length && !(await d.own(from)).length) from = back
    } catch (e) {
      if (e instanceof Told) throw e
      if (!(e instanceof Http && e.code === 404)) throw new Told('지메일을 읽지 못했습니다. 잠시 뒤 다시 눌러 주세요.', 502)
    }
  }
  const own = new Set(await d.own([...new Set([...from, ...to, ...cc])])), out = (a: string[]) => a.filter(x => !own.has(x))
  const mine = from.length > 0 && from.every(x => own.has(x)) || (m.labels ?? []).includes('SENT')
  // 우리가 보낸 메일이면 그 받는 사람에게 이어 쓰고, 받은 메일이면 보낸 사람에게 답하고 나머지는 참조로
  let first = mine ? out(to) : out(from), rest = mine ? out(cc) : [...out(to), ...out(cc)]
  if (!first.length) { first = rest; rest = [] }
  first = [...new Set(first)].slice(0, 20)
  return { status: 200, body: { to: first, cc: [...new Set(rest)].filter(x => !first.includes(x)).slice(0, 20 - first.length), subject: replySubject(subject) } }
}

// ---------------------------------------------------------------- 들어온 요청
export async function handle(authorization: string | null, body: unknown, d: Deps): Promise<Reply> {
  try {
    const me = await identify(authorization, d)
    const b = body && typeof body === 'object' && !Array.isArray(body) ? (body as Json) : {}
    if (b.action === 'send') return await send(b, me, d)
    if (b.action === 'check') return await check(b, me, d)
    if (b.action === 'reply') return await replyTo(b, d)
    throw new Told('알 수 없는 작업입니다.')
  } catch (e) {
    if (e instanceof Told) return { status: e.status, body: { error: e.message } }
    return { status: 500, body: { error: '메일 작업을 하지 못했습니다. 잠시 뒤 다시 눌러 주세요.' } }
  }
}
