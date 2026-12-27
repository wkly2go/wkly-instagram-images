// 회사 자료 공유 링크 (2026-12-27) — 받는 분은 로그인 없이 그 자료 하나만 보고 내려받는다
//  - 링크의 토큰은 만들 때 한 번만 보이고 DB 에는 sha256 만 둔다(lib/estimateShare.ts 와 같은 방식). 메일 · 알림은 보내지 않는다
export const DOC_SHARE_TOKEN_RE = /^[0-9a-f]{64}$/
export const DOC_SHARE_DAYS = [7, 30, 90] as const
export const docSharePath = (token: string) => `/d/${token}`
export interface DocShare { id: string; doc_id: string; expires_at: string; revoked_at: string | null; created_by: string | null; created_at: string; views: number; last_viewed_at: string | null }
export const DOC_SHARE_COLS = 'id,doc_id,expires_at,revoked_at,created_by,created_at,views,last_viewed_at'
export const docShareLive = (s: Pick<DocShare, 'expires_at' | 'revoked_at'>, now = Date.now()) => !s.revoked_at && Date.parse(s.expires_at) > now
export const isPdf = (name: string, mime?: string | null) => mime === 'application/pdf' || /\.pdf$/i.test(name)
export const isImage = (name: string, mime?: string | null) => /^image\/(png|jpe?g|gif|webp)$/.test(mime ?? '') || /\.(png|jpe?g|gif|webp)$/i.test(name)
/** 효과 버전 — 웹 화면을 통째로 묶은 파일(lib/webDeck.ts) */
export const isWeb = (name: string) => /\.web\.zip$/i.test(name)

/** 받는 분 화면이 서버에서 받는 것 */
export interface SharedDoc { title: string; company: string; file_name: string; file_size: number; mime: string; expires_at: string; url: string; download_url: string; /** 효과 버전이면 짝 PDF 이름 */ download_name?: string }
export type OpenedDoc = { ok: true; doc: SharedDoc } | { ok: false; reason: 'gone' | 'network' }
export async function openSharedDoc(token: string): Promise<OpenedDoc> {
  const base = import.meta.env.VITE_SUPABASE_URL as string | undefined, anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined
  if (import.meta.env.DEV && import.meta.env.VITE_COMPANY_HARNESS === '1') return { ok: true, doc: { title: '[시험] 포트폴리오', company: '더위클리', file_name: String(import.meta.env.VITE_COMPANY_SHARE_NAME ?? 'sample.pdf'), file_size: Number(import.meta.env.VITE_COMPANY_PDF_SIZE ?? 0), mime: '', expires_at: '2027-01-26T00:00:00Z', url: String((import.meta.env.VITE_COMPANY_SHARE_NAME && import.meta.env.VITE_COMPANY_WEB) || (import.meta.env.VITE_COMPANY_PDF ?? '')), download_url: String(import.meta.env.VITE_COMPANY_PDF ?? '') } }
  if (!base || !anon) return { ok: false, reason: 'gone' }
  try {
    const r = await fetch(`${base}/functions/v1/company-share`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: anon }, body: JSON.stringify({ token }), referrerPolicy: 'no-referrer' })
    if (r.status === 404) return { ok: false, reason: 'gone' }
    return r.ok ? { ok: true, doc: (await r.json()) as SharedDoc } : { ok: false, reason: 'network' }
  } catch { return { ok: false, reason: 'network' } }
}
