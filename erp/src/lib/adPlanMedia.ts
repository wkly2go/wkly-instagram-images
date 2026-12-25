// 광고 집행안의 매체별 금액 묶기 (화면 components/AdPlanCard.tsx)
import type { AdPlan } from './adPlan'

/** 매체 금액을 회사마다 묶음: 이름이 '더위클리 · 구글 검색' 꼴이면 앞이 회사. 회사가 없으면 그 이름 그대로 한 줄 */
export interface MediaGroup { name: string; amount: number; note?: string; lines: AdPlan['media'] }
export function mediaGroups(media: AdPlan['media']): MediaGroup[] {
  const out: MediaGroup[] = []
  for (const m of media) {
    const at = m.name.indexOf(' · ')
    if (at < 0) { out.push({ ...m, lines: [] }); continue }
    const name = m.name.slice(0, at), line = { ...m, name: m.name.slice(at + 3) }, had = out.find(g => g.name === name && g.lines.length)
    if (had) { had.lines.push(line); had.amount += m.amount } else out.push({ name, amount: m.amount, lines: [line] })
  }
  return out
}
