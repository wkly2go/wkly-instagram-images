/** 연락처(사람) 구분 — 직접 고른 값(contacts.kind)이 우선, 비어 있으면 직함 · 메모 · 거래처로 짐작 (AI 없음) */
export const CONTACT_KINDS = ['마케터', '영업·기획', '디자인·제작', '협력사', '회사운영', '미디어·홍보', '공공기관', '기타'] as const
export type ContactKind = (typeof CONTACT_KINDS)[number]

const RULES: [ContactKind, RegExp][] = [
  ['회사운영', /세무|회계|노무|법무|변호사|법무사|은행|보험|임대|부동산|총무|인사팀|경영지원|관리팀/],
  ['공공기관', /주무관|사무관|공단|공사\b|시청|구청|군청|진흥원|재단|센터장|조달/],
  ['미디어·홍보', /홍보|\bPR\b|기자|에디터|매거진|언론|편집/i],
  ['마케터', /마케팅|마케터|브랜드|\bBM\b|\bMD\b|CRM|퍼포먼스|광고|커뮤니케이션|콘텐츠/i],
]
const LATE: [ContactKind, RegExp][] = [
  ['디자인·제작', /디자인|디자이너|시공|제작|목공|전기|도장|설계|현장|소장|인테리어|VMD|인쇄|사인/i],
  ['영업·기획', /영업|기획|\bPM\b|\bAE\b|세일즈|사업개발|전략/i],
]

export function isContactKind(v: unknown): v is ContactKind {
  return typeof v === 'string' && (CONTACT_KINDS as readonly string[]).includes(v)
}

/** who: 직함 · 메모 · kind, company: 거래처 이름 · 구분 */
export function contactKind(who: { kind?: string | null; title?: string | null; memo?: string | null }, company?: { name?: string | null; category?: string | null } | null): ContactKind {
  if (isContactKind(who.kind)) return who.kind
  const text = [who.title, who.memo].filter(Boolean).join(' ')
  const all = `${text} ${company?.name ?? ''}`
  for (const [k, re] of RULES) if (re.test(k === '회사운영' || k === '공공기관' ? all : text)) return k
  if (company?.category === '협력사') return '협력사'
  for (const [k, re] of LATE) if (re.test(text)) return k
  return '기타'
}

/** true when the kind shown was guessed, not picked */
export const kindGuessed = (who: { kind?: string | null }) => !isContactKind(who.kind)
