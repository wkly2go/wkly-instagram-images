// 사업계획서 폴더 잠금의 순수 규칙 (2027-01-02 · 시험 tests/plan-box.test.ts)
import { PLAN_CATEGORY, type CompanyDoc, type DocGroupRow } from './companyRules.ts'

export const leftText = (sec: number) => (sec >= 60 ? `${Math.ceil(sec / 60)}분 남음` : `${Math.max(0, sec)}초 남음`)
/** 번호는 네 자리씩 띄어 보인다 */
export const codeText = (code: string) => code.replace(/(\d{4})(?=\d)/g, '$1 ')
/** 서버가 잠겼다고 답했는가 — 화면도 바로 닫는다 */
export const isShut = (e: unknown) => e instanceof Error && /^잠겨 있습니다/.test(e.message)
/** 화면을 찍거나 인쇄 · 저장 · 복사하려는 키. 브라우저가 알려 주는 것만 — 휴대폰의 캡처나 다른 기기로 찍는 것은 알 수 없다 */
export function sealKey(e: Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'shiftKey'>): '캡처 키 누름' | '인쇄 누름' | 'block' | null {
  const k = e.key.toLowerCase()
  if (k === 'printscreen' || (e.metaKey && e.shiftKey && ['3', '4', '5', '#', '$', '%', 's'].includes(k))) return '캡처 키 누름'
  if (!e.ctrlKey && !e.metaKey) return null
  return k === 'p' ? '인쇄 누름' : ['s', 'c', 'a', 'x', 'u'].includes(k) ? 'block' : null
}
/** 이 폴더에 들어 있는데 아직 팀 공개 자리에 있는 자료와 그 짝 PDF — DB 의 planbox_has 와 같은 뜻 */
export function toSeal(docs: readonly CompanyDoc[], groups: readonly DocGroupRow[]): CompanyDoc[] {
  const box = groups.find(g => g.tab === 'docs' && g.auto === PLAN_CATEGORY)
  const inside = docs.filter(d => d.kind === '자료' && (d.group_id ? d.group_id === box?.id : d.admin_only && d.category.trim() === PLAN_CATEGORY)), pair = new Set(inside.map(d => d.pdf_doc_id))
  return docs.filter(d => !d.admin_only && (inside.includes(d) || pair.has(d.id)))
}
