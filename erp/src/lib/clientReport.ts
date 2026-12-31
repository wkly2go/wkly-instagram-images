// 고객용 진행 보고 (2026-12-31 · 시험 tests/client-report.test.ts) — 그 주에 끝난 일 · 다음 할 일 · 현장 사진을 PDF 한 부로
//  고객에게 나가는 자료라 정해진 칸만 새 객체에 옮기고, 금액 · 업체 · 사람 이름 · 연락처 · 내부 낱말 · 파일 이름이 든 줄은 빼기 전까지 만들지 못하게 함
import { wrapText } from './adCreative.ts'
import { addDays, mondayOf } from './date.ts'
import { MAIL_NAMES, type MailCompany } from './mailRules.ts'
import { kstDay } from './siteDaily.ts'
import type { Task } from './types'

export const MAX_PHOTOS = 18
export const MAX_LINE = 80
export const MAX_NAME = 60
const MAX_NEXT = 8
const MAX_DONE = 20

// ── 그 주의 자료 ──
export interface ReportWeek { from: string; to: string; nextTo: string }
/** 그 날이 든 주 (월 ~ 일) 와 다음 주 일요일 */
export function reportWeek(day: string): ReportWeek {
  const from = mondayOf(day)
  return { from, to: addDays(from, 6), nextTo: addDays(from, 13) }
}
/** 처음 고르는 주: 월 · 화에는 지난주, 그 밖에는 이번 주 */
export const firstWeek = (today: string) => reportWeek(today <= addDays(mondayOf(today), 1) ? addDays(today, -7) : today)

export const cleanLine = (s: string) => s.normalize('NFC').replace(/\s+/g, ' ').trimStart()
const titleOf = (t: Pick<Task, 'title'>) => cleanLine(t.title).replace(/^\[공정\]\s*/, '').trim().slice(0, MAX_LINE)
/** 저절로 만든 사무 할 일 (제출 준비 · 고칠 것 · 계산서 · 문의 · 제작 · 알림 · 채팅에서 온 것) — 공정표(design:)와 할 일 템플릿은 넣음 */
const OFFICE = /^(bid|bidpast|docfix|invoice|inquiry|studio|notif|chat):/
const WEEKDAYS = '일월화수목금토'
export const dayText = (d: string) => `${d.slice(5, 7)}.${d.slice(8, 10)} (${WEEKDAYS[new Date(`${d}T00:00:00Z`).getUTCDay()]})`

export type ReportTask = Pick<Task, 'title' | 'status' | 'start_date' | 'due_date' | 'completed_at' | 'origin_ref'>
export function reportTasks(tasks: readonly ReportTask[], w: ReportWeek, today: string): { done: string[]; next: { text: string; when: string }[] } {
  const own = tasks.filter(t => !OFFICE.test(t.origin_ref ?? '') && titleOf(t))
  // 여러 사람에게 나눠 준 같은 할 일은 한 줄
  const seen = new Set<string>()
  const once = (text: string) => !seen.has(text) && !!seen.add(text)
  const done = own.map(t => ({ t, d: t.status === '완료' ? kstDay(t.completed_at) : '' })).filter(x => x.d >= w.from && x.d <= w.to)
    .sort((a, b) => a.d.localeCompare(b.d)).map(x => titleOf(x.t)).filter(once).slice(0, MAX_DONE)
  // 이번 주를 보고하면 이번 주에 남은 일부터, 지난주를 보고하면 그다음 날부터
  const since = today > w.to ? addDays(w.to, 1) : today < w.from ? w.from : today
  const inNext = (d: string | null | undefined) => !!d && d >= since && d <= w.nextTo
  const next = own.filter(t => t.status !== '완료' && (inNext(t.start_date) || inNext(t.due_date) || t.status === '진행 중' && !(t.start_date && t.start_date > w.nextTo)))
    .map(t => {
      const a = inNext(t.start_date) ? t.start_date! : null, b = t.due_date && t.due_date >= since ? t.due_date : null
      return { text: titleOf(t), at: a ?? b ?? since, when: a && b && a < b ? `${dayText(a).slice(0, 5)} ~ ${dayText(b).slice(0, 5)}` : a ?? b ? dayText((a ?? b)!) : '진행 중' }
    })
    .sort((a, b) => a.at.localeCompare(b.at)).filter(x => once(x.text)).slice(0, MAX_NEXT).map(({ text, when }) => ({ text, when }))
  return { done, next }
}

// ── 고객에게 나가면 안 되는 글 ──
export interface LeakRule { label: string; re: RegExp }
const TITLES = '대표|이사|실장|팀장|부장|차장|과장|대리|주임|사원|반장|소장|사장|매니저|기사'
const SURNAME = '김이박최정강조윤장임한오서신권황안송류유전홍고문양손배백허남심노하곽성차구민'
/** 업체 칸에 적힌 말이 이름이 아니라 공종 · 항목일 때 */
const GENERIC = new Set('목공 전기 조명 도장 철거 타일 유리 가구 간판 청소 운반 설비 금속 공구 안전 조경 장비 이사 방수 주방 바닥 벽체 도배 배관 기타 미정 미확정 인테리어 폐기물 식대 자재 현장 용달 퀵 택배 주차 숙박 교통 운영 디자인 설계 시공 제작 설치 인쇄 출력 렌탈 대관 촬영 사진 영상 협력업체 담당자 관리자'.split(' '))
const MONEY = [
  /[₩￦$€]\s*\d[\d,.]*/,
  // 1,200mm · W1,200 처럼 치수나 개수는 금액이 아님
  /(?<![\d,.]|[wdhx×]\s?|(?:가벽|가로|세로|높이|너비|깊이|길이|폭)\s?)\d{1,3}(?:,\d{3})+(?!\d|\s*(?:mm|cm|m(?![a-z])|㎡|x|×|\*|k(?![a-z])|lx|룩스|개|장|명|여\s*명|평|부|매(?!입|출)|세트|피스))(?:\s*원)?/i,
  /\d[\d.,]*\s*(?:억|천\s*만|백\s*만|만(?!\s*(?:명|여\s*명|부|개|장|회|매(?!입|출)|세트))|천\s*원|원(?!형|목|단|통|색|본|칙))(?:\s*원)?/,
  // 3천 · 1.5천 · 5백
  /\d[\d.,]*[천백](?!\s*(?:명|여\s*명|개|장|부|매(?!입|출)|세트|피스|회|세대|색|만|원|화점))/,
  /[일이삼사오육칠팔구수몇]?[십백천만억]+\s*원(?!형|목|단|통|색|본|칙)/,
  /(?<!\d)(?!0\d{8,10}(?!\d)|20\d{6}(?!\d))\d{7,}(?!\d)/,
]
const CONTACT = [/[^\s@]+@[^\s@]+\.[a-z]{2,}/i, /(?:https?:\/\/|www\.)\S+/i, /(?<!\d)(?:\+?82[-\s.]?1|0)\d{1,2}[-.\s)]{0,2}\d{3,4}[-.\s]?\d{4}(?!\d)/, /(?<!\d)1[568]\d{2}-\d{4}(?!\d)/, /(?<!\d)(?!20\d\d-|\d\d-\d\d-\d\d(?!\d))\d{2,6}-\d{2,6}-\d{2,8}(?!\d)/]
const INSIDE = /원가|견적|단가|금액|가격(?!표)|추가금|정산|결제(?!\s*(?:대(?!금|행|장|기|상)|카운터|단말|화면))|계산서|청구|선급금|착수금|보증금|계좌|대관료|임대료|수수료|(?:제작|철거|설치|시공|운송|디자인|용역|인쇄|촬영)비(?!품|교|닐|주얼|상|밀|율)|비밀\s*번호|대외비|불만|입금|송금|지급|잔금|선금|중도금|기성금|미수|부가세|공급가|영수증(?!\s*(?:포토|이벤트))|법인\s*카드|경비(?!실|원|업|초)|비용|예산|매출|매입\s*(?:금|액|세금|자료|계산서|처|내역)|수익|할인(?!\s*배너)|네고|발주(?!처|자)|계약|노무|인건비|공사비|자재비|재료비|운반비|예가(?![가-힣])|일당|급여|이윤|마진|하도급|외주|협력사|업체|실행\s*(?:예산|내역|가|견적)|내부\s*(?:검토|용|공유|회의(?!실)|자료|메모|협의|확인|보고|의견)|독촉|클레임|컴플레인/
const FILE = /[^\s/]*\.(?:jpe?g|png|gif|heic|webp|pdf|xlsx?|hwpx?|docx?|pptx?|csv|zip|dwg|dxf|skp|psd|ai|mp4|mov)(?![a-z])|(?:IMG|DSC|DJI)[_-]?\d+|KakaoTalk\w*/i
const BASE: [string, RegExp][] = [
  ...MONEY.map((re): [string, RegExp] => ['금액', re]), ...CONTACT.map((re): [string, RegExp] => ['연락처', re]), ['내부 낱말', INSIDE], ['파일 이름', FILE],
  ['사람 이름', new RegExp(`(?<![가-힣])[${SURNAME}][가-힣]{0,2}\\s?(?:실장|팀장|부장|(?<!주)차장|과장|대리|주임|반장|소장|(?<!행|공|농)사장)(?:님|(?![가-힣])|(?=이|가|은|는|과|와|께|에게)(?!이크|가구|이트))`)],
  // 대표 · 이사 · 기사 · 매니저는 다른 뜻도 있어(대표 이미지 · 이사 일정) 성 바로 뒤이거나 '님'이나 만나는 말이 붙을 때만
  ['사람 이름', new RegExp(`(?<![가-힣])[${SURNAME}](?:\\s?(?:대표|이사|기사|매니저)(?:님|(?![가-힣]))|[가-힣]{1,2}\\s?(?:대표|이사|기사|매니저)(?:님|\\s*(?:미팅|통화|면담|연락|방문)))`)],
]
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** '(주)한빛목공 (김한빛)' · '한빛목공 김한빛 대표' → 회사 이름과 사람 이름 따로 */
function nameParts(raw: string): string[] {
  const s = raw.normalize('NFC').replace(/\[[^\]]*\]|\(주\)|㈜|주식회사|유한회사|\(유\)/g, ' ')
  const out = [s.replace(/\([^)]*\)/g, ' '), ...[...s.matchAll(/\(([^)]*)\)/g)].map(m => m[1])].map(x => x.replace(/\s+/g, ' ').trim())
  const m = new RegExp(`^(.+?)\\s+([${SURNAME}][가-힣]{1,2})(?:\\s*(?:${TITLES}))?님?$`).exec(out[0])
  if (m) out.push(m[1], m[2])
  return out.filter(x => x.length > 1 && !GENERIC.has(x) && !/^[\d\s.-]+$/.test(x))
}
function nameRe(name: string): RegExp {
  const c = [...name.toLowerCase().replace(/\s+/g, '')]
  const body = c.map(esc).join('\\s*')
  // 두 글자 이름은 흔한 낱말의 일부일 수 있어 따로 서 있을 때만
  if (c.length < 3) return new RegExp(`(?<![가-힣a-z0-9])${body}(?=$|[^가-힣a-z0-9]|(?:님|씨|${TITLES}|에서|에게|측|에|와|과|은|는|이|가|을|를|로|의)(?![가-힣]))`, 'i')
  return new RegExp(`${/[a-z0-9]/.test(c[0]) ? '(?<![a-z0-9])' : ''}${body}${/[a-z0-9]/.test(c[c.length - 1]) ? '(?![a-z0-9])' : ''}`, 'i')
}
export interface LeakNames { vendors: readonly string[]; people: readonly string[]; clients: readonly string[]; contacts: readonly string[] }
/** 이 프로젝트에서 막을 이름들 (한 번 만들어 줄마다 씀) */
export function leakRules(n: LeakNames): LeakRule[] {
  const seen = new Set<string>()
  const of = (label: string, list: readonly string[]) => list.filter(x => !seen.has(x) && !!seen.add(x)).map(x => ({ label, re: nameRe(x) }))
  const given = n.people.map(x => x.trim()).filter(x => /^[가-힣]{3}$/.test(x)).map(x => ({ label: '팀원 이름', re: new RegExp(`(?<![가-힣])${x.slice(1)}\\s?(?:님|씨|${TITLES})`) }))
  return [
    ...BASE.map(([label, re]) => ({ label, re })),
    ...of('팀원 이름', n.people.map(x => x.normalize('NFC').trim()).filter(x => x.length > 1)), ...given,
    ...of('업체 이름', n.vendors.flatMap(nameParts)),
    ...of('다른 거래처 이름', n.clients.flatMap(nameParts)),
    // 담당자 칸에 '구매팀 담당'처럼 적은 것은 이름이 아님
    ...of('다른 거래처 담당자', n.contacts.map(x => x.trim()).filter(x => /^[가-힣]{3}$/.test(x) && !new RegExp(`담당|관리|팀$|${TITLES}`).test(x))),
  ]
}
/** 걸린 까닭 ('금액: 500만') — 없으면 고객에게 보여도 되는 글 */
export function unsafe(text: string, rules: readonly LeakRule[]): string[] {
  const s = text.normalize('NFC').replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/[\uff01-\uff5e]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
  const out = new Map<string, string>()
  for (const { label, re } of rules) if (!out.has(label)) { const m = re.exec(s); if (m) out.set(label, `${label}: ${m[0].trim()}`) }
  return [...out.values()]
}

// ── 보고 한 부 (허용 칸만) ──
export interface ClientReportDoc { brand: string; name: string; from: string; to: string; done: string[]; next: { text: string; when: string }[]; photos: { id: string; day: string }[] }
export interface ReportSource {
  company: MailCompany; name: string; week: ReportWeek
  done: readonly { text: string }[]; next: readonly { text: string; when?: string }[]; photos: readonly { id: string; day: string }[]
}
const text = (s: string, max: number) => cleanLine(s).trim().slice(0, max)
export const buildClientReport = (s: ReportSource): ClientReportDoc => ({
  brand: MAIL_NAMES[s.company], name: text(s.name, MAX_NAME), from: s.week.from, to: s.week.to,
  done: s.done.map(x => text(x.text, MAX_LINE)).filter(Boolean),
  next: s.next.map(x => ({ text: text(x.text, MAX_LINE), when: x.when ?? '' })).filter(x => x.text),
  photos: s.photos.slice(0, MAX_PHOTOS).map(p => ({ id: p.id, day: p.day })),
})
const KEYS = ['brand', 'name', 'from', 'to', 'done', 'next', 'photos']
const DAY = /^\d{4}-\d\d-\d\d$/
const extra = (o: object, ok: string[]) => Object.keys(o).filter(k => !ok.includes(k)).map(k => `넣을 수 없는 칸: ${k}`)
/** 만들기 직전에 한 번 더 — 비어 있어야 만들 수 있음 */
export function reportLeaks(r: ClientReportDoc, rules: readonly LeakRule[]): string[] {
  return [
    ...extra(r, KEYS), ...r.next.flatMap(x => extra(x, ['text', 'when'])), ...r.photos.flatMap(x => extra(x, ['id', 'day'])),
    ...(Object.values(MAIL_NAMES).includes(r.brand) ? [] : ['보내는 회사 이름이 다릅니다']),
    ...[r.from, r.to, ...r.photos.map(p => p.day)].filter(d => !DAY.test(d)).map(() => '날짜를 읽지 못했습니다'),
    ...r.next.filter(x => !/^(|진행 중|\d\d\.\d\d( \([일월화수목금토]\)| ~ \d\d\.\d\d))$/.test(x.when)).map(() => '날짜를 읽지 못했습니다'),
    ...[r.name, ...r.done, ...r.next.map(x => x.text)].flatMap(s => unsafe(s, rules)),
  ]
}
/** 드라이브 · 첨부 이름 — 프로젝트 이름을 넣지 않음 (이름에 '실행' 같은 낱말이 있으면 메일 첨부 확인에 걸림) */
export const reportFileName = (day: string) => `진행보고_${day.slice(2).replaceAll('-', '')}.pdf`

// ── 사진 고르기 ──
/** 실측 · 하자 · 참고 사진은 내부용이라 처음에는 고르지 않음 */
export const heldKind = (path: string): string | null => /실측|치수|하자|참고|레퍼런스|reference|도면/i.exec(path.normalize('NFC'))?.[0] ?? null
/** 날마다 고르게, 하루 안에서는 띄엄띄엄 */
export function pickPhotos(list: readonly { id: string; day: string; held?: string | null }[], max = 9): string[] {
  const by = new Map<string, string[]>()
  for (const p of [...list].sort((a, b) => a.day.localeCompare(b.day))) if (!p.held) by.set(p.day, [...(by.get(p.day) ?? []), p.id])
  const days = [...by.values()], take = days.map(() => 0)
  for (let left = max; left > 0 && days.some((d, i) => take[i] < d.length);) days.forEach((d, i) => { if (left && take[i] < d.length) { take[i]++; left-- } })
  return days.flatMap((d, i) => Array.from({ length: take[i] }, (_, k) => d[Math.floor(k * d.length / take[i])]))
}

// ── 쪽 배치 (A4 · 1240×1754 칸) ──
export const PAGE = { w: 1240, h: 1754, m: 110 }
export type ReportOp =
  | { k: 'text'; x: number; y: number; text: string; size: number; weight: number; tone: 'ink' | 'sub'; right?: boolean }
  | { k: 'rule'; y: number; tone: 'ink' | 'line' }
  | { k: 'photo'; id: string; x: number; y: number; w: number; h: number }
export type Measure = (s: string, size: number, weight: number) => number
const dots = (d: string) => d.replaceAll('-', '.')

export function pagesOf(r: ClientReportDoc, size: Record<string, { w: number; h: number }>, measure: Measure): ReportOp[][] {
  const { w: W, h: H, m: M } = PAGE, IN = W - M * 2, END = H - 150
  const pages: ReportOp[][] = [[]]
  let y = M
  const put = (...ops: ReportOp[]) => pages[pages.length - 1].push(...ops)
  // 폭보다 긴 낱말이 있으면 낱말을 끊지 않고 그 줄의 글자를 줄임
  const block = (s: string, width: number, want: number, weight: number, one = false) => {
    const long = Math.max(...(one ? [s] : s.split(/\s+/)).map(x => measure(x, want, weight)))
    const fs = long > width ? want * width / long * 0.99 : want
    return { fs, rows: one ? [s] : wrapText(x => measure(x, fs, weight), s, width) }
  }
  const fresh = () => {
    pages.push([])
    const t = block(r.name, IN - 380, 24, 600, true)
    put({ k: 'text', x: M, y: M, text: r.name, size: t.fs, weight: 600, tone: 'ink' }, { k: 'text', x: W - M, y: M, text: `${dots(r.from)} ~ ${dots(r.to)}`, size: 24, weight: 400, tone: 'sub', right: true }, { k: 'rule', y: M + 24, tone: 'line' })
    y = M + 96
  }
  put({ k: 'text', x: M, y, text: '진행 보고', size: 26, weight: 600, tone: 'ink' }, { k: 'text', x: W - M, y, text: r.brand, size: 26, weight: 400, tone: 'sub', right: true }, { k: 'rule', y: y + 26, tone: 'ink' })
  y += 116
  const name = block(r.name, IN, 54, 700)
  for (const s of name.rows) { put({ k: 'text', x: M, y, text: s, size: name.fs, weight: 700, tone: 'ink' }); y += name.fs * 1.3 }
  put({ k: 'text', x: M, y: y - 14, text: `${dots(r.from)} ~ ${dots(r.to)}`, size: 28, weight: 400, tone: 'sub' })
  y += 84

  const head = (s: string, first: number) => {
    if (y + 60 + first > END) fresh()
    put({ k: 'text', x: M, y, text: s, size: 32, weight: 700, tone: 'ink' })
    y += 22
  }
  const list = (title: string, rows: { text: string; when?: string }[]) => {
    const cells = rows.map(x => ({ x, t: block(x.text, IN - (x.when ? 260 : 0), 28, 400) }))
    const tall = (c: (typeof cells)[number]) => c.t.rows.length * 42 + 30
    cells.forEach((c, i) => {
      if (!i) head(title, tall(c))
      else if (y + tall(c) > END) fresh()
      put({ k: 'rule', y, tone: i ? 'line' : 'ink' })
      if (c.x.when) put({ k: 'text', x: W - M, y: y + 46, text: c.x.when, size: 26, weight: 400, tone: 'sub', right: true })
      c.t.rows.forEach((s, n) => put({ k: 'text', x: M, y: y + 46 + n * 42, text: s, size: c.t.fs, weight: 400, tone: 'ink' }))
      y += tall(c)
    })
    if (cells.length) y += 76
  }
  list('한 일', r.done.map(text => ({ text })))
  list('다음 할 일', r.next)

  // 사진: 자르지 않고 같은 높이로 맞춰 한 줄을 채움 (한 쪽에 세 줄)
  const GAP = 24, TALL = 395
  const rows: { h: number; list: { id: string; day: string; ratio: number }[] }[] = []
  let row: { id: string; day: string; ratio: number }[] = []
  const fit = () => (IN - GAP * (row.length - 1)) / row.reduce((n, p) => n + p.ratio, 0)
  for (const p of r.photos) {
    const s = size[p.id]
    if (!s?.w || !s.h) continue
    row.push({ ...p, ratio: s.w / s.h })
    if (fit() <= TALL) { rows.push({ h: fit(), list: row }); row = [] }
  }
  if (row.length) rows.push({ h: Math.min(TALL, fit()), list: row })
  rows.forEach((g, i) => {
    if (!i) { head('현장 사진', g.h + 60); y += 14 } else if (y + g.h + 44 > END) fresh()
    let x = M
    for (const p of g.list) {
      put({ k: 'photo', id: p.id, x, y, w: g.h * p.ratio, h: g.h }, { k: 'text', x, y: y + g.h + 32, text: dayText(p.day), size: 22, weight: 400, tone: 'sub' })
      x += g.h * p.ratio + GAP
    }
    y += g.h + 68
  })
  pages.forEach((ops, i) => ops.push({ k: 'rule', y: H - 112, tone: 'line' }, { k: 'text', x: M, y: H - 72, text: r.brand, size: 22, weight: 400, tone: 'sub' }, { k: 'text', x: W - M, y: H - 72, text: `${i + 1} / ${pages.length}`, size: 22, weight: 400, tone: 'sub', right: true }))
  return pages
}
