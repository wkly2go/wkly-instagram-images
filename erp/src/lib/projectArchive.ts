// 끝난 프로젝트 카드 (2026-12-19 · 타사 장점 B6): 끝난 프로젝트마다 기간 · 거래처 · 함께 한 업체 · 한 일 · 참고할 점을 한 장으로 모으고 낱말로 찾음. AI 없음 · 금액은 넣지 않음.
export interface ArcProject { id: string; code?: string | null; old_code?: string | null; name: string; client_id: string | null; category: string; status: string; start_date: string | null; end_date: string | null; location: string | null; description: string | null; drive_url?: string | null; division?: string | null; lessons?: string | null; closeout_at?: string | null }
export interface ArcPayment { project_id: string | null; direction: string; payee: string | null; category: string | null; status?: string | null }
export interface ArcTask { project_id: string | null; status: string; phase?: string | null }
export interface ArcCard {
  project: ArcProject
  client: string
  days: number | null
  /** 함께 한 업체: 공사구분마다 이름 (많이 거래한 순) */
  vendors: { category: string; names: string[] }[]
  vendorCount: number
  tasksDone: number
  tasksAll: number
  phases: string[]
  /** 찾기용 글 (소문자) */
  hay: string
}

const SKIP_CATEGORY = /^(노무비|운영비|자재 구매|광고주)$/
const SKIP_PAYEE = /^(기타|발주처)$/
const dayNum = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 86_400_000

/** 끝난 프로젝트(완료) → 카드. 최근에 끝난 것부터 */
export function buildArchive(projects: readonly ArcProject[], clients: readonly { id: string; name: string }[], tasks: readonly ArcTask[], payments: readonly ArcPayment[]): ArcCard[] {
  const clientName = new Map(clients.map(c => [c.id, c.name]))
  const cards: ArcCard[] = []
  for (const p of projects) {
    if (p.status !== '완료' || /0000$/.test(p.code ?? '')) continue
    const byCat = new Map<string, Map<string, number>>()
    for (const pay of payments) {
      if (pay.project_id !== p.id || pay.direction !== '지급' || pay.status === '취소') continue
      const name = (pay.payee ?? '').trim()
      const cat = (pay.category ?? '').trim() || '기타'
      if (!name || SKIP_PAYEE.test(name) || SKIP_CATEGORY.test(cat)) continue
      const m = byCat.get(cat) ?? new Map<string, number>()
      m.set(name, (m.get(name) ?? 0) + 1)
      byCat.set(cat, m)
    }
    const vendors = [...byCat.entries()].map(([category, m]) => ({ category, names: [...m.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).map(x => x[0]) })).sort((a, b) => b.names.length - a.names.length || a.category.localeCompare(b.category, 'ko'))
    const mine = tasks.filter(t => t.project_id === p.id)
    const phases = [...new Set(mine.map(t => (t.phase ?? '').trim()).filter(Boolean))].slice(0, 8)
    const client = (p.client_id && clientName.get(p.client_id)) || ''
    const days = p.start_date && p.end_date && p.end_date >= p.start_date ? dayNum(p.end_date) - dayNum(p.start_date) + 1 : null
    const names = vendors.flatMap(v => v.names)
    cards.push({
      project: p, client, days, vendors, vendorCount: new Set(names).size, tasksDone: mine.filter(t => t.status === '완료').length, tasksAll: mine.length, phases,
      hay: [p.code, p.old_code, p.name, client, p.category, p.location, p.description, p.lessons, ...vendors.map(v => v.category), ...names, ...phases].filter(Boolean).join(' ').toLowerCase(),
    })
  }
  return cards.sort((a, b) => (b.project.end_date ?? b.project.start_date ?? '').localeCompare(a.project.end_date ?? a.project.start_date ?? '') || a.project.name.localeCompare(b.project.name, 'ko'))
}

/** 낱말을 모두 담은 카드만 (빈칸으로 여러 낱말) */
export function searchArchive(cards: readonly ArcCard[], q: string): ArcCard[] {
  const words = q.toLowerCase().split(/\s+/).filter(Boolean)
  return words.length ? cards.filter(c => words.every(w => c.hay.includes(w))) : [...cards]
}

/** 자주 함께 한 업체 (여러 프로젝트에서 본 순) — 찾기 칸 아래 빠른 낱말 */
export function topVendors(cards: readonly ArcCard[], max = 8): { name: string; projects: number }[] {
  const n = new Map<string, number>()
  for (const c of cards) for (const name of new Set(c.vendors.flatMap(v => v.names))) n.set(name, (n.get(name) ?? 0) + 1)
  return [...n.entries()].filter(x => x[1] >= 2).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], 'ko')).slice(0, max).map(([name, projects]) => ({ name, projects }))
}
