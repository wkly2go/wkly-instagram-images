// 구독 메일 읽기 규칙 (순수 함수 · 시험 tests/subs-sync.test.ts)
//  메일에 적힌 것만 돌려준다. 못 읽은 금액 · 날짜는 null 로 두고 짐작해서 채우지 않는다. 카드 번호 · 승인 번호 · 주문 번호는 읽지 않는다
export type Kind = '결제' | '새 구독' | '갱신 예정' | '해지 예정' | '해지' | '실패' | '영수증'
export interface SubEvent {
  key: string; service: string; kind: Kind; happened_on: string; plan: string | null; cycle: '월' | '연' | null
  amount: number | null; currency: 'KRW' | 'USD' | null; next_on: string | null; known: boolean; mail_id: string; sender: string
}
export interface Mail { id: string; from: string; subject: string; text: string; day: string; trusted: boolean; pdf?: string }

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
const iso = (y: number, m: number, d: number): string | null => {
  const t = new Date(Date.UTC(y, m - 1, d))
  return y > 2000 && t.getUTCMonth() === m - 1 && t.getUTCDate() === d ? t.toISOString().slice(0, 10) : null
}
const NAMED = '([A-Za-z]{3,9})\\.? (\\d{1,2}),? (\\d{4})', KOR = '(\\d{4})[년.] ?(\\d{1,2})[월.] ?(\\d{1,2})'
/** 글에서 처음 나오는 날짜 — Dec 12, 2026 · 2026년 12월 5일 · 11월 29, 2026 */
export function firstDate(s: string): string | null {
  const hits: [number, string | null][] = []
  const en = new RegExp(NAMED).exec(s); if (en) hits.push([en.index, iso(+en[3], MONTHS.indexOf(en[1].slice(0, 3).toLowerCase()) + 1, +en[2])])
  const ko = new RegExp(KOR).exec(s); if (ko) hits.push([ko.index, iso(+ko[1], +ko[2], +ko[3])])
  const mixed = /(\d{1,2})월 (\d{1,2})일?, (\d{4})/.exec(s); if (mixed) hits.push([mixed.index, iso(+mixed[3], +mixed[1], +mixed[2])])
  return hits.filter(h => h[1]).sort((a, b) => a[0] - b[0])[0]?.[1] ?? null
}
const num = (s: string | undefined): number | null => { const n = Number((s ?? '').replace(/,/g, '')); return s && Number.isFinite(n) ? n : null }
/** 처음 나오는 금액 — $35.13 · US$22.00 · $1197.00USD · ₩643,200 · 72,270 원 */
export function firstMoney(s: string): { amount: number; currency: 'KRW' | 'USD' } | null {
  const m = /(?:US)?\$ ?([\d,]+(?:\.\d{1,2})?)|₩ ?([\d,]+)|([\d,]{3,}) ?원/.exec(s)
  const n = num(m?.[1] ?? m?.[2] ?? m?.[3])
  return m && n != null && n > 0 ? { amount: n, currency: m[1] ? 'USD' : 'KRW' } : null
}
const cycleOf = (s: string): '월' | '연' | null => (/연간|매년|annual|yearly|per year/i.test(s) ? '연' : /월간|매월|매달|monthly|per month|30일/i.test(s) ? '월' : null)
const address = (from: string) => (/<([^>]+)>/.exec(from)?.[1] ?? from).trim().toLowerCase()
const domainOf = (from: string) => address(from).split('@')[1] ?? ''
const ends = (d: string, base: string) => d === base || d.endsWith('.' + base)

export function parseMail(m: Mail): SubEvent[] {
  const d = domainOf(m.from), t = m.text.replace(/\s+/g, ' '), s = m.subject
  const ev = (key: string, service: string, kind: Kind, more: Partial<SubEvent> = {}): SubEvent => ({
    key, service, kind, happened_on: m.day, plan: null, cycle: null, amount: null, currency: null, next_on: null, known: m.trusted, mail_id: m.id, sender: d, ...more,
  })
  const failed = /payment (?:was )?(?:failed|unsuccessful|declined)|failed payment|결제.{0,8}실패|결제하지 못/i.test(s)

  if (ends(d, 'supabase.com')) {
    if (failed) return [ev('supabase', 'Supabase', '실패')]
    if (!/payment received|receipt/i.test(s)) return []
    return [ev('supabase', 'Supabase', '결제', { ...firstMoney(t), cycle: '월', happened_on: firstDate(/paid on .*/i.exec(t)?.[0] ?? '') ?? m.day })]
  }
  if (ends(d, 'figma.com')) {
    if (failed) return [ev('figma', 'Figma', '실패')]
    if (!/영수증|receipt/i.test(s)) return []
    const total = [...t.matchAll(/(?:총액|합계|total)(?! ?(?:tax|세금))[^$₩\d]{0,40}((?:US)?\$ ?[\d,.]+|₩ ?[\d,]+)/gi)].pop()?.[1]
    // 영수증 아래 안내 글에 늘 '연간 요금제'가 있어, 요금제 이름 뒤 괄호(월간 · 연간)를 먼저 본다
    const cycle = cycleOf(/(?:팀|team) ?\(([^)]{1,20})\)/i.exec(t)?.[1] ?? t), paid = firstDate(s) ?? m.day
    return [ev('figma', 'Figma', '결제', { ...(total ? firstMoney(total) : null), cycle, happened_on: paid })]
  }
  if (ends(d, 'openai.com')) {
    const plan = /ChatGPT (Business|Pro(?: \d+)?|Plus|Go|Team)/i.exec(t)?.[1] ?? null
    if (!plan) return []
    const key = /business|team/i.test(plan) ? 'chatgpt-business' : 'chatgpt', service = `ChatGPT ${plan}`
    if (/새로 이용하시는 플랜|your new plan/i.test(s)) {
      const total = /(?:총 금액|total(?! ?tax))[^$₩\d]{0,12}((?:US)?\$ ?[\d,.]+|₩ ?[\d,]+)/i.exec(t)?.[1]
      const order = /(?:주문 날짜|order date).*/i.exec(t)?.[0] ?? ''
      return [ev(key, service, '새 구독', { plan, ...(total ? firstMoney(total) : null), cycle: cycleOf(t), happened_on: firstDate(order) ?? m.day })]
    }
    if (/갱신되지 않습니다|will not renew/i.test(s)) return [ev(key, service, '해지 예정', { plan, next_on: firstDate(t) })]
    if (/구독이 종료|subscription has ended/i.test(s)) return [ev(key, service, '해지', { plan })]
    return failed ? [ev(key, service, '실패', { plan })] : []
  }
  if (ends(d, 'trimble.com')) {
    if (failed) return [ev('sketchup', 'SketchUp Pro (Trimble)', '실패')]
    return /결제 확인|payment confirm/i.test(s) ? [ev('sketchup', 'SketchUp Pro (Trimble)', '결제', { ...firstMoney(t), cycle: '연' })] : []
  }
  if (ends(d, 'chaos.com')) {
    if (failed) return [ev('enscape', 'Enscape (Chaos)', '실패')]
    if (!/payment was successfully/i.test(s)) return []
    const on = /processed on (\d{1,2})\/(\d{1,2})\/(\d{4})/i.exec(t)
    return [ev('enscape', 'Enscape (Chaos)', '결제', { ...firstMoney(t), cycle: '연', happened_on: (on && iso(+on[3], +on[1], +on[2])) || m.day })]
  }
  if (ends(d, 'vaiv.kr')) {
    if (!/결제 예정/.test(s)) return []
    return [ev('vaiv', 'vaiv', '갱신 예정', { plan: /\(([^)]+)\)/.exec(s)?.[1] ?? null, ...firstMoney(t), cycle: '월', next_on: firstDate(/결제 예정일.*/.exec(t)?.[0] ?? '') })]
  }
  // 쇼핑 결제도 같은 곳에서 오므로 상품 이름이 구독 · 도메인일 때만
  if (ends(d, 'kcp.co.kr')) {
    const shop = /구매상점명[ |]*([^|]+?)[ |]*주문상품명/.exec(t)?.[1]?.trim() ?? '', item = /주문상품명[ |]*([^|]+?)[ |]*사이트주소/.exec(t)?.[1]?.trim() ?? ''
    if (!shop || !/도메인|호스팅|구독|정기|멤버십|이용권|연장|라이선스/.test(item)) return []
    return [ev(`shop:${shop}`, shop, '결제', { plan: item, ...firstMoney(/결제금액.*/.exec(t)?.[0] ?? ''), happened_on: firstDate(/결제일시.*/.exec(t)?.[0] ?? '') ?? m.day, known: m.trusted && shop === '가비아' })]
  }
  if (address(m.from) === 'payments-noreply@google.com') {
    const cloud = /(\d{4}년 \d{1,2}월 \d{1,2}일) ?에 ₩ ?([\d,]+) ?의 결제 금액이 Google Cloud/.exec(t) // 태그 자리에 빈칸이 남음
    if (cloud) return [ev('google-cloud', 'Google Cloud', '결제', { amount: num(cloud[2]), currency: 'KRW', happened_on: firstDate(cloud[1]) ?? m.day })]
    if (!/Google Workspace.*(?:인보이스|invoice)/i.test(s)) return failed && /workspace/i.test(s + t) ? [ev('google-workspace', 'Google Workspace', '실패')] : []
    const p = (m.pdf ?? '').replace(/\s+/g, ' '), out: SubEvent[] = []
    const line = /Google Workspace (Business \w+|Enterprise \w+)[^$]{0,80}? (\d{1,3}) ([\d,]+\.\d{2})/.exec(p)
    out.push(ev('google-workspace', 'Google Workspace', '결제', { plan: line?.[1] ?? null, amount: num(line?.[3]), currency: line ? 'USD' : null, cycle: '월' }))
    const dom = /도메인 등록[^$]{0,60}? (\d{1,3}) ([\d,]+\.\d{2})/.exec(p)
    if (dom) out.push(ev('google-domain', '도메인 (Google Workspace)', '결제', { amount: num(dom[2]), currency: 'USD', cycle: '연' }))
    return out
  }
  if (address(m.from) === 'workspace-noreply@google.com') {
    if (!/successfully renewed/i.test(s)) return []
    return [ev('google-domain', '도메인 (Google Workspace)', '갱신 예정', { cycle: '연', next_on: firstDate(/through .*/i.exec(t)?.[0] ?? '') })]
  }
  // 처음 보는 곳: 결제가 있었거나 끝났다고 제목에 적힌 메일만 후보로 (바로 넣지 않고 사람이 고름)
  if (/뉴스레터|newsletter|체험|trial|평가판|할인|제안|^\(광고\)|^re:|^fwd?:/i.test(s)) return []
  if (!/구독|멤버십|정기 ?결제|자동 ?결제|이용권|subscription|membership/i.test(s)) return []
  const kind: Kind | null = failed ? '실패' : /취소|해지|종료|cancell?ed|ended/i.test(s) ? '해지' : /결제|영수증|청구|갱신|receipt|invoice|payment|renew|confirmed/i.test(s) ? '결제' : null
  if (!kind) return []
  return [ev(`mail:${d}`, (/^\s*"?([^"<]+?)"?\s*</.exec(m.from)?.[1] ?? d).slice(0, 60), kind, { ...firstMoney(`${s} ${t}`), cycle: cycleOf(`${s} ${t}`), known: false })]
}
/** 영수증이 왔다는 사실만 적는 곳 — 본문은 받지 않는다 (제목 · 날짜만) */
export const receiptOnly = (m: Omit<Mail, 'text'>): SubEvent[] => (ends(domainOf(m.from), 'anthropic.com') && /receipt/i.test(m.subject)
  ? [{ key: 'claude', service: 'Claude (Anthropic)', kind: '영수증', happened_on: m.day, plan: null, cycle: null, amount: null, currency: null, next_on: null, known: m.trusted, mail_id: m.id, sender: domainOf(m.from) }] : [])

/** 받는 주소마다 따로 온 같은 영수증은 한 번만 */
export function dedupe(list: SubEvent[]): SubEvent[] {
  const seen = new Map<string, SubEvent>()
  for (const e of list) {
    const k = dedupeKey(e), had = seen.get(k)
    if (!had) seen.set(k, e)
  }
  return [...seen.values()].sort((a, b) => a.happened_on.localeCompare(b.happened_on))
}
export const dedupeKey = (e: SubEvent) => [e.key, e.kind, e.happened_on, e.amount ?? '-', e.next_on ?? '-'].join('|')

export const htmlToText = (h: string) => h.replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ').replace(/<!--[\s\S]*?-->/g, ' ').replace(/<[^>]+>/g, ' ')
  .replace(/&nbsp;|&zwnj;|&shy;/g, ' ').replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').replace(/[\u034f\u00ad\u200b-\u200d\ufeff]/g, '').replace(/\s+/g, ' ').trim()
