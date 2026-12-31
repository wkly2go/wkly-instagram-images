import type { ProjectDoc } from './api'

// 업체 견적서 (2026-12-03 대표 지시 '업체 견적 바로 볼 수 있도록 만들어')
//  - 프로젝트 문서(project_docs · 종류 '견적서')에 이름을 '[업체명] 파일이름' 으로 저장 → DB 변경 없이 업체마다 구분
//  - 이름표가 어느 업체와도 안 맞는 견적서는 발주처(매출)에게 낸 우리 견적서로 봄
// 맥에서 올린 파일 이름은 풀어쓴 한글이라 견줄 때 맞춤 (2026-12-31)
const norm = (s: string) => s.normalize('NFC').replace(/\s|㈜|\(주\)|주식회사/g, '').toLowerCase()
// 이름표 뒤 빈칸은 있어도 없어도 같음 (2026-12-17 '[원아크릴]아트리어-포켓몬.xls' 처럼 붙여 쓴 것이 우리 견적서로 잘못 보이던 것)
const tagOf = (name: string) => /^\[([^\]]+)\]\s*/.exec(name)?.[1] ?? null

export const vendorDocName = (payee: string, fileName: string) => `[${payee.trim()}] ${fileName}`
/** 화면에 보일 파일 이름 (업체 이름표 뗌) */
export const docLabel = (name: string) => name.replace(/^\[[^\]]+\]\s*/, '')

/** 이 업체의 견적서 (받은 순서 그대로 · 보통 최근 것 먼저) */
export function vendorEstimates(docs: ProjectDoc[], payee: string): ProjectDoc[] {
  const key = norm(payee)
  if (!key) return []
  return docs.filter(d => {
    const tag = d.kind === '견적서' ? tagOf(d.name) : null
    return tag != null && norm(tag) === key
  })
}

/** 어느 매입 업체 것도 아닌 견적서 = 발주처에게 낸 견적서 */
export function clientEstimates(docs: ProjectDoc[], vendorNames: string[]): ProjectDoc[] {
  const keys = new Set(vendorNames.map(norm).filter(Boolean))
  return docs.filter(d => {
    if (d.kind !== '견적서') return false
    const tag = tagOf(d.name)
    return tag == null || !keys.has(norm(tag))
  })
}
