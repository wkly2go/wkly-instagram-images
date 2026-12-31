// 메일 쓰기의 순수 규칙 (2026-12-31 · 시험 tests/mail-rules.test.ts) — 주소 · 제목 · 글 틀 · 보내기 전에 막을 것
//  마지막 확인은 서버가 다시 함(DB mail_draft_save · mail_send_take) — 여기는 누르기 전에 알려 주는 쪽
import { INQUIRY_MAILBOX } from './inquiryThreads.ts'
import type { Profile, Project } from './types'

export type MailCompany = 'AR' | 'TW'
export type MailStatus = '작성 중' | '보내는 중' | '보냄' | '보내지 못함' | '확인 필요'
export type MailFileRef = { src: 'drive' | 'company'; id: string; name: string }
export interface MailFile extends MailFileRef { size: number; mime: string; modified_at: string | null }
/** mail_files_check 의 답 — ok 가 아니면 붙일 수 없는 파일 · warns 는 보내기 전에 사람이 볼 것 */
export interface MailFileCheck { id: string; name: string; size: number | null; mime: string | null; modified_at: string | null; ok: boolean; warns: string[] | null }
/** 저장하는 칸 (표 mail_outbox 와 같은 이름) */
export interface MailDraft {
  project_id: string | null
  client_id: string | null
  company: MailCompany
  to_addrs: string[]
  cc_addrs: string[]
  bcc_addrs: string[]
  subject: string
  body: string
  sign: string
  files: MailFile[]
  reply_mail: string | null
}
export interface MailOut extends MailDraft {
  id: string
  author_id: string
  status: MailStatus
  rev: number
  error: string | null
  asked_at: string | null
  sent_at: string | null
  gmail_id: string | null
  gmail_thread: string | null
  created_at: string
  updated_at: string
}
/** 보낸 결과. unknown 이면 다시 보내지 않고 '보냈는지 확인'만 · rev 는 늦은 보내기를 막으려고 저장 번호를 올렸을 때의 새 번호 */
export interface MailResult { status: 'sent' | 'rejected' | 'unknown'; error?: string; rev?: number }
/** 저장하는 창과 그 창에서의 차례 — 저장은 됐는데 답만 끊겼을 때 같은 창이 이어 저장하게 (DB mail_draft_save) */
export interface SaveMark { win: string; seq: number }

export const MAIL_FROM = INQUIRY_MAILBOX
/** 받는 분에게 보이는 회사 이름 (서버 mail-send/mime.ts 와 같게) */
export const MAIL_NAMES: Record<MailCompany, string> = { AR: '아트리어디자인스튜디오', TW: '더위클리' }
export const MAX_BYTES = 18 * 1024 * 1024
export const MAX_FILES = 10
export const MAX_ADDRS = 20
/** 누른 뒤 정말 보내기까지 — 그 안에 취소하면 아무것도 나가지 않음 */
export const UNDO_SECONDS = 5

export const mailCompanyOf = (p: Pick<Project, 'code' | 'division'> | null | undefined): MailCompany => (p ? ((p.division ?? p.code?.slice(0, 2)) === 'AR' ? 'AR' : 'TW') : 'TW')
/** 프로젝트 없이 거래처에게 쓸 때의 회사: 거래처에 정해 둔 회사 하나 → 그 거래처의 최근 프로젝트 → 거래처 화면이 보이는 회사(기록이 없으면 아트리어) · 거래처도 없으면 더위클리 */
export function mailCompanyOfClient(c: { id: string; companies?: MailCompany[] | null } | null | undefined, projects: Pick<Project, 'code' | 'division' | 'client_id' | 'created_at'>[]): MailCompany {
  if (!c) return 'TW'
  if (c.companies?.length === 1) return c.companies[0]
  const last = projects.filter(p => p.client_id === c.id).sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? ''))[0]
  return last ? mailCompanyOf(last) : c.companies?.[0] ?? 'AR'
}
export const fromName = (c: MailCompany, me: Pick<Profile, 'name'>) => `${MAIL_NAMES[c]} ${me.name}`

// ── 주소 ──
const ADDR = /^[a-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[a-z0-9!#$%&'*+/=?^_`{|}~-]+)*@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/
export const isAddr = (s: string) => s.length <= 254 && ADDR.test(s)
/** 붙여 넣은 글에서 주소를 뽑음: '홍길동 <a@b.c>, d@e.f' · '홍길동 a@b.c' · '이메일: a@b.c' · '홍길동(a@b.c)' · 못 읽은 조각은 bad 로 돌려줌 (버리지 않음) */
export function parseAddrs(text: string): { list: { addr: string; name: string | null }[]; bad: string[] } {
  const list: { addr: string; name: string | null }[] = []
  const bad: string[] = []
  const one = (raw: string, name: string | null) => {
    const addr = raw.trim().replace(/^mailto:/i, '').toLowerCase()
    if (!isAddr(addr)) bad.push(raw.trim())
    else if (!list.some(x => x.addr === addr)) list.push({ addr, name })
  }
  // 따옴표 안의 쉼표('"김, 하늘" <a@b.c>')에서는 나누지 않음
  for (const part of text.split(/[,;\n\r\t]+(?=(?:[^"]*"[^"]*")*[^"]*$)/)) {
    const t = part.trim()
    if (!t) continue
    const m = /^(.*?)<([^<>]*)>$/.exec(t)
    // 주소가 딱 하나 섞인 글이면 그 주소를 쓰고 나머지는 이름으로 (칸 이름 '이메일:' 은 이름이 아님)
    const w = m || isAddr(t.toLowerCase()) ? [] : t.replace(/mailto:/gi, '').split(/[\s()[\]<>"|:：]+/).map(x => x.replace(/\.$/, '')).filter(Boolean)
    const hit = w.filter(x => x.includes('@'))
    if (m) one(m[2], m[1].replace(/"/g, '').trim() || null)
    else if (hit.length === 1 && isAddr(hit[0].toLowerCase()) && w.length > 1) one(hit[0], w.filter(x => x !== hit[0] && !/^(이메일|메일|주소|e-?mail|mail|담당자?)$/i.test(x)).join(' ') || null)
    else for (const w of /\s/.test(t) && t.split(/\s+/).every(x => x.includes('@')) ? t.split(/\s+/) : [t]) one(w, null)
  }
  return { list, bad }
}
/** 여러 칸에 같은 주소가 있으면 앞 칸(받는 사람 → 참조 → 숨은 참조)에만 */
export function uniqueAddrs(...groups: string[][]): string[][] {
  const seen = new Set<string>()
  return groups.map(g => g.filter(a => !seen.has(a) && !!seen.add(a)))
}
/** 우리 회사 주소인지 (안내용 · 서버는 private.mail_own 으로 봄) */
export const isOwnAddr = (addr: string, profiles: Pick<Profile, 'email'>[] = []) => /@(?:thewklyn\.com|arteriors\.co\.kr)$/.test(addr) || profiles.some(p => p.email?.trim().toLowerCase() === addr)

// ── 제목 ──
/** 제목 앞에 [연번 프로젝트] 를 붙임 · 이미 있으면 그대로 (답장이 이 프로젝트로 저절로 붙게 하는 표시) */
export const withPrefix = (prefix: string, subject: string) => (prefix.trim() && !subject.includes(prefix.trim()) ? `${prefix.trim()} ${subject.trimStart()}` : subject)
/** 프로젝트를 바꾸면 앞 표시도 바꿈 */
export const swapPrefix = (subject: string, before: string, after: string) => withPrefix(after, before.trim() && subject.startsWith(before.trim()) ? subject.slice(before.trim().length).trimStart() : subject)
/** 서버 mail-send/mime.ts replySubject 와 같은 규칙 */
export const replySubject = (s: string | null | undefined) => (/^\s*(?:re|답장|회신)\s*(?:\[\d+\])?\s*[:\uff1a]/i.test(s ?? '') ? s!.trim() : `Re: ${s?.trim() || '(제목 없음)'}`).slice(0, 200)

// ── 서명 · 글 틀 ──
export const defaultSign = (c: MailCompany, me: Pick<Profile, 'name' | 'title'>) => [[me.name, me.title].filter(Boolean).join(' '), MAIL_NAMES[c], MAIL_FROM].join('\n')

export interface Starter { key: string; label: string; subject: string; lines: string[] }
export const STARTERS: readonly Starter[] = [
  { key: '견적서', label: '견적서 보내기', subject: '견적서 보내드립니다', lines: ['견적서를 보내드립니다.', '첨부 파일을 확인해 주시고, 궁금하신 점은 이 메일로 답해 주세요.'] },
  { key: '제안서', label: '제안서 보내기', subject: '제안서 보내드립니다', lines: ['제안서를 보내드립니다.', '검토해 보시고 의견 주시면 반영하겠습니다.'] },
  { key: '계약서', label: '계약서 보내기', subject: '계약서 보내드립니다', lines: ['계약서를 보내드립니다.', '내용을 확인해 주시고, 고칠 곳이 있으면 알려 주세요.'] },
  { key: '보낸 자료 확인', label: '보낸 견적 · 제안 확인', subject: '보내드린 자료 확인 부탁드립니다', lines: ['지난번 보내드린 내용을 살펴보셨는지 여쭙고자 연락드립니다.', '조정이 필요한 부분이나 궁금하신 점을 이 메일로 알려 주시면 반영하겠습니다.', '검토에 시간이 더 필요하시면 언제쯤 답을 주실 수 있는지만 알려 주셔도 됩니다.'] },
  { key: '진행 보고', label: '진행 보고 보내기', subject: '진행 보고드립니다', lines: ['이번 주 진행 내용을 정리해 보내드립니다.', '첨부 파일을 확인해 주시고, 궁금하신 점은 이 메일로 답해 주세요.'] },
  { key: '자료', label: '파일 보내기', subject: '자료 보내드립니다', lines: ['요청하신 자료를 보내드립니다.', '첨부 파일을 확인해 주세요.'] },
  { key: '자료 요청', label: '자료 요청', subject: '자료 요청드립니다', lines: ['진행에 필요한 자료를 요청드립니다.', '아래 자료를 이 메일로 보내 주세요.', '', '- '] },
  { key: '일정', label: '일정 확인', subject: '일정 확인 부탁드립니다', lines: ['일정을 확인하고자 연락드립니다.', '가능하신 날짜와 시간을 알려 주시면 맞추겠습니다.'] },
]
export interface FillCtx { company: MailCompany; me: Pick<Profile, 'name'>; /** 받는 분이 한 명일 때 그 이름 */ who?: string | null; brand?: string | null; prefix: string }
/** 인사말 두 줄 — 회사나 받는 분을 바꾸면 이 줄만 바꿔 씀 */
export const greet = (c: FillCtx) => `안녕하세요${c.who?.trim() ? `, ${c.who.trim().replace(/\s*님$/, '')}님` : ''}.\n${MAIL_NAMES[c.company]} ${c.me.name}입니다.\n\n`
/** 글 틀 → 제목 · 본문. key 가 없으면 인사말까지만 (제목은 프로젝트 표시만) */
export function fillStarter(key: string | null | undefined, c: FillCtx): { subject: string; body: string } {
  const s = STARTERS.find(x => x.key === key)
  return { subject: withPrefix(c.prefix, s?.subject ?? ''), body: greet(c) + (s ? `${s.lines.join('\n')}${s.lines[s.lines.length - 1] === '- ' ? '' : '\n\n감사합니다.'}` : '') }
}
/** 보내는 회사를 바꾸면 사람이 고친 글에서도 회사 이름을 바꿈: 본문 첫 줄들의 소개 줄('○○ 누구입니다')과 서명의 회사 이름 줄만 (글 속의 다른 언급은 건드리지 않음) */
export function swapCompany(d: Pick<MailDraft, 'body' | 'sign'>, from: MailCompany, to: MailCompany, who = ''): Pick<MailDraft, 'body' | 'sign'> {
  const [a, b] = [MAIL_NAMES[from], MAIL_NAMES[to]]
  const hi = new RegExp(`^\\s*(저는\\s*)?${a}\\s+\\S{1,12}(\\s+\\S{1,8})?\\s*(입니다|드림)\\s*\\.?\\s*$`)
  const intro = d.body.split('\n').map((l, i) => (i < 6 && hi.test(l) && l.includes(who) ? l.replace(a, b) : l))
  return { body: intro.join('\n'), sign: d.sign.split('\n').map(l => (l.trim() === a || l.trim().startsWith(a + ' ') ? l.replace(a, b) : l)).join('\n') }
}
/** 글이나 서명에 남은 다른 회사 이름 (마지막 확인에서 알림) */
export const otherCompany = (d: Pick<MailDraft, 'company' | 'body' | 'sign'>): string | null => {
  const n = MAIL_NAMES[d.company === 'AR' ? 'TW' : 'AR']
  // '더위클리컴퍼니'처럼 더 긴 이름의 일부는 아님
  return new RegExp(`${n}(?!컴퍼니)`).test(`${d.body}\n${d.sign}`) ? n : null
}
/** 저장해 둔 메일 틀의 {{브랜드}} · {{담당자}} · {{보내는사람}} — 모르는 칸은 그대로 남겨 보내기 전에 막음 */
export function fillTemplate(t: { subject: string; body: string }, c: FillCtx): { subject: string; body: string } {
  const v: Record<string, string | null | undefined> = { 브랜드: c.brand, 담당자: c.who?.replace(/\s*님$/, ''), 보내는사람: c.me.name }
  const fill = (s: string) => s.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (all, k: string) => v[k]?.trim() || all)
  return { subject: withPrefix(c.prefix, fill(t.subject)), body: fill(t.body) }
}
/** 붙인 파일로 고르는 글 틀 */
export function starterOfFile(name: string, kind?: string | null): string {
  const n = name.normalize('NFC')
  return kind && STARTERS.some(s => s.key === kind) ? kind : /견적/.test(n) ? '견적서' : /제안/.test(n) ? '제안서' : /계약/.test(n) ? '계약서' : '자료'
}

// ── 첨부 ──
const NATIVE = /^application\/vnd\.google-apps\.(document|spreadsheet|presentation)$/
/** 구글 문서 · 시트 · 슬라이드는 서버가 PDF 로 바꿔 보냄 */
export const isNative = (f: Pick<MailFile, 'mime'>) => NATIVE.test(f.mime)
export const canAttach = (mime: string | null) => !mime?.startsWith('application/vnd.google-apps.') || NATIVE.test(mime)
export const sentName = (f: Pick<MailFile, 'name' | 'mime'>) => (isNative(f) && !/\.pdf$/i.test(f.name) ? `${f.name}.pdf` : f.name)
export const totalBytes = (files: Pick<MailFile, 'size'>[]) => files.reduce((n, f) => n + (f.size || 0), 0)
/** '확인했습니다'를 누른 것 — 서버(mail_send_take p_seen)와 같은 꼴 */
export const seenKeys = (checks: Pick<MailFileCheck, 'id' | 'warns'>[]) => checks.flatMap(c => (c.warns ?? []).map(w => `${c.id}|${w}`))

/** 붙인다고 썼는데 첨부가 없는 메일인지 — 제목 · 본문(답장 포함)에서 봄 · '보내 주세요' 같은 부탁은 아님 */
export function missingFile(d: Pick<MailDraft, 'subject' | 'body' | 'files' | 'reply_mail'>, prefix: string): boolean {
  if (d.files.length) return false
  // 답장 제목은 받은 말 그대로라 보지 않음
  const subject = d.reply_mail || /^\s*(re|답장|회신)\s*[:：]/i.test(d.subject) ? '' : d.subject.replace(prefix.trim(), '')
  if (/첨부|보내\s*드립니다|견적서|제안서|계약서/.test(subject) && !/요청|부탁|문의|회신/.test(subject)) return true
  // 답장 아래에 옮겨 붙인 받은 글('>' 로 시작)은 우리 말이 아님
  return d.body.split('\n').filter(l => !l.startsWith('>')).flatMap(l => l.split(/(?<=[.!?])\s+/)).some(s =>
    (/첨부/.test(s) && !/첨부\s*(해|하여|하셔서|부탁|바랍)[^.]*(주[세시십]|부탁|바랍)|첨부\s*(부탁|바랍|없)|주신\s|받았/.test(s)) || /(견적서|제안서|계약서|자료|파일|도면|시안)[를을]?\s*(함께\s*|다시\s*|먼저\s*)?(보내|전달|송부)\s*드립니다/.test(s))
}

// ── 보내기 전에 막을 것 ──
/** DB mail_has_rrn 과 같은 식 — 태어난 해와 뒤 첫 자리가 맞는 것만 (계좌 · 바코드 번호는 지나감) */
const RRN = /(^|[^0-9])(\d{2}(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\s*[-–]?\s*[1256]|[0-2]\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])\s*[-–]?\s*[3478])\d{6}(?!\d)/
/** 법인등록번호는 먼저 빼고 봄 — 서울 주식회사는 110111 로 시작해 날짜처럼 보임 */
export const hasRrn = (s: string) => RRN.test(s.replace(/법인\s*(등록)?\s*번호\s*[:：]?\s*\d{6}\s*[-–]?\s*\d{7}/g, '').replace(/(^|\D)11011[1-5]\s*[-–]?\s*\d{7}(?!\d)/g, '$1 '))
export function mailProblem(d: MailDraft, c: { prefix: string; greeting: string; typing?: string }): string | null {
  const all = [...d.to_addrs, ...d.cc_addrs, ...d.bcc_addrs]
  if (c.typing?.trim()) return `메일 주소가 아닌 글이 있습니다: ${c.typing.trim()}`
  if (!d.to_addrs.length) return '받는 사람을 넣어 주세요.'
  if (all.length > MAX_ADDRS) return `받는 사람은 참조까지 ${MAX_ADDRS}명까지 넣을 수 있습니다.`
  if (!d.subject.trim() || d.subject.trim() === c.prefix.trim()) return '제목을 적어 주세요.'
  if (!d.body.trim() || d.body.trim() === c.greeting.trim()) return '본문을 적어 주세요.'
  const left = /\{\{[^{}]*\}\}/.exec(`${d.subject}\n${d.body}`)?.[0]
  if (left) return `글 틀에서 채우지 않은 칸이 있습니다: ${left}`
  // 글 틀의 빈 줄표('- ')가 그대로 나가지 않게
  if (d.body.split('\n').some(l => /^\s*[-·•]\s*$/.test(l))) return '본문에 비어 있는 줄표가 있습니다. 내용을 적거나 지워 주세요.'
  // 파일 이름은 줄표가 있는 꼴만 (사진 이름의 13자리 숫자는 시각)
  if (hasRrn([d.subject, d.body, d.sign].join('\n--\n')) || d.files.some(f => /\d{6}\s*[-–]\s*\d{7}/.test(f.name) && hasRrn(f.name))) return '주민등록번호처럼 보이는 숫자가 있습니다. 지운 뒤 보내 주세요.'
  if (d.files.length > MAX_FILES) return `첨부는 ${MAX_FILES}개까지 붙일 수 있습니다.`
  if (totalBytes(d.files) > MAX_BYTES) return '첨부가 18MB 를 넘습니다. 큰 파일은 지메일이나 외부 협업방으로 보내 주세요.'
  return null
}

// ── 목록 ──
/** 5분 넘게 '보내는 중'이면 결과를 모르는 것으로 봄 */
export const mailState = (r: Pick<MailOut, 'status' | 'asked_at'>, now = Date.now()): MailStatus => (r.status === '보내는 중' && now - Date.parse(r.asked_at ?? '') > 5 * 60_000 ? '확인 필요' : r.status)
/** 같은 대화는 가장 최근 한 통만 (받은 차례와 상관없이) */
export function latestThreads<T extends { thread_id: string; sent_at: string | null }>(mails: readonly T[]): T[] {
  const top = new Map<string, T>()
  for (const m of mails) {
    const t = top.get(m.thread_id)
    if (!t || (m.sent_at ?? '') > (t.sent_at ?? '')) top.set(m.thread_id, m)
  }
  return [...top.values()].sort((a, b) => (b.sent_at ?? '').localeCompare(a.sent_at ?? ''))
}
/** 답장 받을 주소를 회사 메일함에서 읽기 전까지 보일 것 (우리가 보낸 메일이면 그때 받은 사람) */
export function replyGuess(m: { from_addr: string | null; to_addr: string | null; labels?: string[] | null }): string[] {
  const mine = m.labels?.includes('SENT') || isOwnAddr((m.from_addr ?? '').toLowerCase())
  return parseAddrs((mine ? m.to_addr : m.from_addr) ?? '').list.map(x => x.addr).filter(a => !isOwnAddr(a))
}
/** 저장한 때 '12:30' (한국 시각) */
export const hhmm = (at: number | string) => new Date(new Date(at).getTime() + 9 * 3600e3).toISOString().slice(11, 16)
export const mmdd = (at: number | string) => new Date(new Date(at).getTime() + 9 * 3600e3).toISOString().slice(5, 10).replace('-', '.')
