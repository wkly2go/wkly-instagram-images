// 견적 고객 확인 링크 (2026-12-22) — 설계 견적(design.estimates) 한 부를 고객이 로그인 없이 보고 '확인' · '수정 요청'을 남기는 링크
//  - 링크에는 32바이트 무작위 토큰이 들어가고, DB 에는 그 토큰의 sha256 만 둔다(public.estimate_shares.token_hash). 링크는 만들 때 한 번만 보인다
//  - 고객에게 보이는 것은 만들 때 찍어 둔 사본(snapshot)뿐 — 품목 · 규격 · 단위 · 수량 · 단가 · 금액 · 합계. 원가 · 업체 · 이익 · 내부 메모는 넣지 않는다
//    (buildShareSnapshot 이 정해진 칸만 새로 옮겨 적는다 · 받은 줄을 통째로 복사하지 않음 · tests/estimate-share.test.ts)
//  - 메일 · 문자는 보내지 않는다. 담당자가 링크를 복사해 직접 전한다. 알림 · 예약 없음 — 결과는 견적 화면을 열 때 보인다

export const SHARE_TOKEN_RE = /^[0-9a-f]{64}$/
export const SHARE_DAYS = 14
export const SHARE_NAME_MAX = 40
export const SHARE_NOTE_MAX = 500
export const SHARE_LINE_MAX = 600
export const SHARE_RESPONSES = ['확인', '수정 요청'] as const
export type ShareResponse = (typeof SHARE_RESPONSES)[number]
export const sharePath = (token: string) => `/e/${token}`

/** 고객에게 보이는 한 줄 */
export interface ShareLine { section: string; item: string; spec: string; unit: string; qty: number; price: number; amount: number }
/** 합계: 견적에 저장된 값 그대로 — supply 공급가액 · vat 부가세 · total 합계.
 *  공급가액 − 품목 합계 같은 값을 여기서 새로 계산해 이름을 붙이지 않는다(절사 · 대행 수수료가 섞여 음수가 되거나 이름이 틀림).
 *  저장된 합계(EstimateTotals)의 나머지 칸(공과잡비 · 기업이윤 · 조정 등)은 고객용으로 이름 붙은 항목이 아니라 옮기지 않는다 */
export interface ShareTotals { supply: number; vat: number; total: number }
export interface ShareSnapshot { v: 1; title: string; revision: number; lines: ShareLine[]; totals: ShareTotals }

/** 견적 화면이 가진 줄 — 이 중 고객용 칸만 골라 옮긴다 (그 밖의 칸이 딸려 와도 버림) */
export interface ShareSourceLine { section?: string | null; trade_code?: string | null; item: string; spec?: string | null; unit?: string | null; qty: number; unit_price: number | null; amount: number | null }
export interface ShareSource {
  title: string
  revision: number
  lines: readonly ShareSourceLine[]
  totals: { supply: string | number; vat: string | number; total: string | number }
  /** 구분이 없는 줄의 묶음 이름 (공종 코드 → 공종 이름) */
  tradeNames?: Record<string, string>
}

const text = (v: unknown, max: number) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max)
const int = (v: unknown) => { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) ? Math.round(n) : 0 }
const qty = (v: unknown) => { const n = typeof v === 'number' ? v : Number(v); return Number.isFinite(n) ? Math.round(n * 1000) / 1000 : 0 }

/** 링크를 만들 수 없는 이유 (없으면 빈 목록) */
export function shareProblems(src: ShareSource): string[] {
  const out: string[] = []
  if (!src.lines.length) out.push('견적 줄이 없습니다.')
  if (src.lines.length > SHARE_LINE_MAX) out.push(`견적 줄이 ${SHARE_LINE_MAX}줄을 넘습니다.`)
  const missing = src.lines.filter(l => l.unit_price == null || l.amount == null).length
  if (missing) out.push(`단가가 없는 항목이 ${missing}개 있습니다. 단가를 넣고 다시 계산한 뒤 만들어 주세요.`)
  if (int(src.totals.total) <= 0) out.push('합계가 없습니다.')
  return out
}

/** 고객용 사본 — 정해진 칸만 새 객체에 옮겨 적는다 */
export function buildShareSnapshot(src: ShareSource): ShareSnapshot {
  const lines: ShareLine[] = src.lines.slice(0, SHARE_LINE_MAX).map(l => ({
    section: text(l.section || (l.trade_code ? src.tradeNames?.[l.trade_code] : '') || '기타', 60),
    item: text(l.item, 200),
    spec: text(l.spec, 300),
    unit: text(l.unit, 20),
    qty: qty(l.qty),
    price: int(l.unit_price),
    amount: int(l.amount),
  }))
  return {
    v: 1,
    title: text(src.title, 120),
    revision: int(src.revision),
    lines,
    totals: { supply: int(src.totals.supply), vat: int(src.totals.vat), total: int(src.totals.total) },
  }
}

const TOP_KEYS = ['v', 'title', 'revision', 'lines', 'totals']
const LINE_KEYS = ['section', 'item', 'spec', 'unit', 'qty', 'price', 'amount']
const TOTAL_KEYS = ['supply', 'vat', 'total']
const extraKeys = (o: unknown, allowed: string[], at: string) =>
  o && typeof o === 'object' && !Array.isArray(o) ? Object.keys(o).filter(k => !allowed.includes(k)).map(k => `${at}${k}`) : [`${at}(모양이 다름)`]
/** 사본에 허락한 칸 말고 다른 칸이 있으면 그 이름들 (없으면 빈 목록) — 저장 직전에 한 번 더 본다 */
export function snapshotLeaks(s: unknown): string[] {
  const top = extraKeys(s, TOP_KEYS, '')
  if (!s || typeof s !== 'object') return top
  const x = s as { lines?: unknown; totals?: unknown }
  const lines = Array.isArray(x.lines) ? x.lines.flatMap((l, i) => extraKeys(l, LINE_KEYS, `lines[${i}].`)) : ['lines(모양이 다름)']
  return [...top, ...lines, ...extraKeys(x.totals, TOTAL_KEYS, 'totals.')]
}

/** 고객 화면용 묶음: 구분(또는 공종)별 줄과 소계 — 처음 나온 순서대로 */
export function shareGroups(lines: readonly ShareLine[]): { name: string; rows: ShareLine[]; sum: number }[] {
  const names = [...new Set(lines.map(l => l.section))]
  return names.map(name => { const rows = lines.filter(l => l.section === name); return { name, rows, sum: rows.reduce((s, l) => s + l.amount, 0) } })
}

// ── 토큰 ──────────────────────────────────────────────────────────────
const hex = (b: Uint8Array) => [...b].map(x => x.toString(16).padStart(2, '0')).join('')
/** 32바이트 무작위 토큰 (16진수 64자) */
export function newShareToken(): string { return hex(globalThis.crypto.getRandomValues(new Uint8Array(32))) }
/** 토큰의 sha256 (16진수 64자) — DB 에는 이것만 둔다 */
export async function shareTokenHash(token: string): Promise<string> {
  return hex(new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))))
}

// ── 담당자 쪽 ─────────────────────────────────────────────────────────
/** 담당자가 보는 링크 한 건 (토큰 · 사본은 목록에 싣지 않음) */
export interface EstimateShare {
  id: string
  estimate_id: string
  expires_at: string
  revoked_at: string | null
  created_by: string | null
  created_at: string
  responded_at: string | null
  response: ShareResponse | null
  responder_name: string | null
  responder_note: string | null
}
/** 목록에서 읽는 칸 — 토큰 해시 · 사본은 읽지 않는다 */
export const ESTIMATE_SHARE_COLS = 'id,estimate_id,expires_at,revoked_at,created_by,created_at,responded_at,response,responder_name,responder_note'
export type ShareState = '확인' | '수정 요청' | '취소' | '만료' | '대기'
export function shareState(s: Pick<EstimateShare, 'expires_at' | 'revoked_at' | 'response'>, now: Date = new Date()): ShareState {
  if (s.response) return s.response
  if (s.revoked_at) return '취소'
  return new Date(s.expires_at).getTime() <= now.getTime() ? '만료' : '대기'
}
/** 견적 한 부의 가장 새 고객 답 (없으면 null) — 견적 화면의 표시에 씀 */
export function latestResponse(shares: readonly EstimateShare[], estimateId: string): EstimateShare | null {
  return shares.filter(s => s.estimate_id === estimateId && s.response && s.responded_at).sort((a, b) => (b.responded_at ?? '').localeCompare(a.responded_at ?? ''))[0] ?? null
}
export interface EstimateShareApi {
  /** 견적 여러 부의 고객 확인 링크 (새것부터) */
  listEstimateShares(estimateIds: string[]): Promise<EstimateShare[]>
  /** 링크 만들기 — 토큰은 이때 한 번만 돌려준다 */
  createEstimateShare(estimateId: string, snapshot: ShareSnapshot): Promise<{ share: EstimateShare; token: string }>
  /** 링크 끄기 (지우지 않음) */
  revokeEstimateShare(id: string): Promise<void>
}

// ── 고객 쪽 (서버 함수 estimate_share_view · estimate_share_respond 와 같은 규칙) ──
export interface ShareView { snapshot: ShareSnapshot; expires_at: string; response: ShareResponse | null; responded_at: string | null }
/** 앞뒤에서 떼는 빈 글자 — 서버 함수 estimate_share_respond 의 btrim 글자 목록과 같아야 한다(시험이 마이그레이션 글과 견줌).
 *  빈칸 · 탭 · 줄 바꿈(\n \r) · 쪽 넘김 · 세로 탭 · 줄 안 바꾸는 빈칸(U+00A0) · 전각 빈칸(U+3000) */
export const SHARE_TRIM_SQL = String.raw`E' \t\n\r\f\u000B\u00A0\u3000'`
const TRIM_RE = /^[ \t\n\r\f\v\u00a0\u3000]+|[ \t\n\r\f\v\u00a0\u3000]+$/g
/** 이름 · 남길 말 다듬기 — 화면 · 체험 보관 · 서버가 같은 규칙 (빈 글자뿐이면 빈 글) */
export const shareTrim = (v: string) => String(v ?? '').replace(TRIM_RE, '')
/** 글자 수 — 서버 char_length 와 같게 코드 포인트로 센다 */
const chars = (v: string) => [...v].length
/** 답을 보낼 수 있는지 — 서버도 같은 것을 다시 본다 */
export function respondProblem(response: string, name: string, note: string): string | null {
  if (!(SHARE_RESPONSES as readonly string[]).includes(response)) return '확인 또는 수정 요청을 골라 주세요.'
  const n = shareTrim(name), t = shareTrim(note)
  if (!n) return '이름을 적어 주세요.'
  if (chars(n) > SHARE_NAME_MAX) return `이름은 ${SHARE_NAME_MAX}자까지 적을 수 있습니다.`
  if (chars(t) > SHARE_NOTE_MAX) return `남기실 말은 ${SHARE_NOTE_MAX}자까지 적을 수 있습니다.`
  if (response === '수정 요청' && !t) return '고칠 내용을 적어 주세요.'
  return null
}

// ── 체험 모드 보관 (브라우저 저장소 · 서버 없음) ─────────────────────────
interface Store { getItem(k: string): string | null; setItem(k: string, v: string): void }
type DemoRow = EstimateShare & { token_hash: string; snapshot: ShareSnapshot }
const DEMO_KEY = 'wkly-demo-estimate-shares'
const demoRead = (st: Store): DemoRow[] => { try { const v = JSON.parse(st.getItem(DEMO_KEY) ?? '[]') as unknown; return Array.isArray(v) ? (v as DemoRow[]) : [] } catch { return [] } }
const demoWrite = (st: Store, rows: DemoRow[]) => { try { st.setItem(DEMO_KEY, JSON.stringify(rows.slice(0, 30))) } catch { /* 보관 못 해도 화면은 계속 */ } }
const bare = ({ token_hash: _h, snapshot: _s, ...row }: DemoRow): EstimateShare => row
const live = (r: DemoRow, now: Date) => !r.revoked_at && new Date(r.expires_at).getTime() > now.getTime()
export const demoShares = {
  list(st: Store, estimateIds: string[]): EstimateShare[] { return demoRead(st).filter(r => estimateIds.includes(r.estimate_id)).map(bare) },
  async create(st: Store, estimateId: string, snapshot: ShareSnapshot, by: string | null, now: Date = new Date()): Promise<{ share: EstimateShare; token: string }> {
    const leaks = snapshotLeaks(snapshot)
    if (leaks.length) throw new Error(`고객용 사본에 넣을 수 없는 칸이 있습니다: ${leaks.join(', ')}`)
    const token = newShareToken()
    const row: DemoRow = {
      id: `es-${now.getTime().toString(36)}${token.slice(0, 6)}`, estimate_id: estimateId, token_hash: await shareTokenHash(token), snapshot,
      expires_at: new Date(now.getTime() + SHARE_DAYS * 86_400_000).toISOString(), revoked_at: null, created_by: by, created_at: now.toISOString(),
      responded_at: null, response: null, responder_name: null, responder_note: null,
    }
    demoWrite(st, [row, ...demoRead(st)])
    return { share: bare(row), token }
  },
  revoke(st: Store, id: string, now: Date = new Date()) { demoWrite(st, demoRead(st).map(r => (r.id === id && !r.revoked_at ? { ...r, revoked_at: now.toISOString() } : r))) },
  /** 없음 · 만료 · 취소는 모두 같은 null */
  async view(st: Store, token: string, now: Date = new Date()): Promise<ShareView | null> {
    if (!SHARE_TOKEN_RE.test(token)) return null
    const h = await shareTokenHash(token)
    const r = demoRead(st).find(x => x.token_hash === h)
    return r && live(r, now) ? { snapshot: r.snapshot, expires_at: r.expires_at, response: r.response, responded_at: r.responded_at } : null
  },
  /** 한 번만 · 살아 있는 동안만 */
  async respond(st: Store, token: string, response: string, name: string, note: string, now: Date = new Date()): Promise<boolean> {
    if (!SHARE_TOKEN_RE.test(token) || respondProblem(response, name, note)) return false
    const h = await shareTokenHash(token)
    const rows = demoRead(st)
    const r = rows.find(x => x.token_hash === h)
    if (!r || !live(r, now) || r.responded_at) return false
    demoWrite(st, rows.map(x => (x === r ? { ...x, responded_at: now.toISOString(), response: response as ShareResponse, responder_name: shareTrim(name), responder_note: shareTrim(note) || null } : x)))
    return true
  },
}
