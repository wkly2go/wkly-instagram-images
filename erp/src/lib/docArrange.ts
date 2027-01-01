// 회사 자료실 묶음 정리 — 저장을 누르기 전까지 화면에서만 바뀌는 초안 (2026-12-31 · 시험 tests/doc-arrange.test.ts)
import { homeGroup, type CompanyDoc, type DocGroup, type DocGroupRow } from './companyRules.ts'

export interface DraftGroup { id: string; auto: DocGroup | null; name: string; docs: string[] }
export interface Draft { groups: DraftGroup[]; titles: Record<string, string>; removed: string[] }
export interface ArrangeSave { groups: { id: string; name: string; sort: number }[]; removed: string[]; docs: { id: string; group_id: string | null; group_sort: number | null; title?: string }[] }

export const draftOf = (blocks: readonly { group: DocGroupRow; docs: readonly CompanyDoc[] }[]): Draft =>
  ({ groups: blocks.map(b => ({ id: b.group.id, auto: b.group.auto, name: b.group.name, docs: b.docs.map(d => d.id) })), titles: {}, removed: [] })

/** 카드를 묶음 to 로 (before 자리 앞 · 없으면 맨 뒤) */
export function moveDoc(d: Draft, id: string, to: string, before: string | null = null): Draft {
  if (id === before || !d.groups.some(g => g.id === to)) return d
  return { ...d, groups: d.groups.map(g => {
    const left = g.docs.filter(x => x !== id)
    if (g.id !== to) return left.length === g.docs.length ? g : { ...g, docs: left }
    const at = before ? left.indexOf(before) : -1
    return { ...g, docs: at < 0 ? [...left, id] : [...left.slice(0, at), id, ...left.slice(at)] }
  }) }
}
const swapped = <T,>(list: T[], i: number, by: number): T[] => { const j = i + by; if (i < 0 || j < 0 || j >= list.length) return list; const n = [...list]; [n[i], n[j]] = [n[j], n[i]]; return n }
export const stepDoc = (d: Draft, id: string, by: -1 | 1): Draft => ({ ...d, groups: d.groups.map(g => (g.docs.includes(id) ? { ...g, docs: swapped(g.docs, g.docs.indexOf(id), by) } : g)) })
export const stepGroup = (d: Draft, id: string, by: -1 | 1): Draft => ({ ...d, groups: swapped(d.groups, d.groups.findIndex(g => g.id === id), by) })
/** 묶음을 다른 묶음(at)의 앞이나 뒤로 */
export function placeGroup(d: Draft, id: string, at: string, after: boolean): Draft {
  const g = d.groups.find(x => x.id === id), left = d.groups.filter(x => x.id !== id), i = left.findIndex(x => x.id === at)
  return !g || i < 0 ? d : { ...d, groups: [...left.slice(0, i + Number(after)), g, ...left.slice(i + Number(after))] }
}
/** 새 묶음은 맨 위 (긴 화면에서 만든 것이 바로 보이게) */
export const addGroup = (d: Draft, id: string): Draft => ({ ...d, groups: [{ id, auto: null, name: '', docs: [] }, ...d.groups] })
export const renameGroup = (d: Draft, id: string, name: string): Draft => ({ ...d, groups: d.groups.map(g => (g.id === id ? { ...g, name } : g)) })
/** 묶음만 지우고 자료는 파일 형식의 기본 묶음으로 돌려보냄 */
export function dropGroup(d: Draft, id: string, docs: readonly CompanyDoc[]): Draft {
  const g = d.groups.find(x => x.id === id)
  if (!g || g.auto) return d
  const back = (k: DocGroup) => g.docs.filter(x => { const doc = docs.find(y => y.id === x); return doc && homeGroup(doc) === k })
  return { ...d, removed: [...d.removed, id], groups: d.groups.filter(x => x.id !== id).map(x => (x.auto && back(x.auto).length ? { ...x, docs: [...x.docs, ...back(x.auto)] } : x)) }
}
export function draftProblem(d: Draft): string | null {
  const names = d.groups.map(g => g.name.trim())
  if (names.some(n => !n)) return '폴더 이름을 적어 주세요.'
  const twice = names.find((n, i) => names.indexOf(n) !== i)
  if (twice) return `'${twice}' 폴더가 둘입니다. 이름을 다르게 적어 주세요.`
  if (Object.values(d.titles).some(t => !t.trim())) return '자료 이름을 적어 주세요.'
  return null
}
/** 처음과 달라진 것만 보낸다 — 카드가 빠지기만 한 묶음은 차례를 적지 않아 새 자료가 하던 대로 정렬된다. 달라진 것이 없으면 null */
export function draftSave(first: Draft, d: Draft, docs: readonly CompanyDoc[]): ArrangeSave | null {
  const out: ArrangeSave['docs'] = [], byId = new Map(docs.map(x => [x.id, x]))
  const titleOf = (id: string) => { const t = d.titles[id]?.trim(); return t && t !== byId.get(id)?.title ? { title: t } : {} }
  for (const g of d.groups) {
    const was = first.groups.find(x => x.id === g.id)?.docs ?? [], stay = was.filter(x => g.docs.includes(x))
    const same = stay.length === g.docs.length && stay.every((x, i) => x === g.docs[i])
    g.docs.forEach((id, i) => {
      const doc = byId.get(id)
      if (!doc) return
      const title = titleOf(id)
      if (!same) out.push({ id, group_id: g.auto === homeGroup(doc) ? null : g.id, group_sort: i + 1, ...title })
      else if ('title' in title) out.push({ id, group_id: doc.group_id ?? null, group_sort: doc.group_sort ?? null, ...title })
    })
  }
  const line = (x: Draft) => JSON.stringify(x.groups.map(g => [g.id, g.name.trim()]))
  const removed = d.removed.filter(id => first.groups.some(g => g.id === id))
  if (!out.length && !removed.length && line(first) === line(d)) return null
  return { groups: d.groups.map((g, i) => ({ id: g.id, name: g.name.trim(), sort: i + 1 })), removed, docs: out }
}
/** 저장하기 바로 앞의 모습으로 돌려놓는 저장 (되돌리기). 지운 묶음은 같은 번호로 다시 만들고, 새로 만든 묶음은 지운다 */
export function undoSave(s: ArrangeSave, groups: readonly DocGroupRow[], docs: readonly CompanyDoc[]): ArrangeSave {
  return {
    groups: groups.map(g => ({ id: g.id, name: g.name, sort: g.sort })),
    removed: s.groups.map(g => g.id).filter(id => !groups.some(g => g.id === id)),
    docs: s.docs.flatMap(x => { const d = docs.find(y => y.id === x.id); return d ? [{ id: d.id, group_id: d.group_id ?? null, group_sort: d.group_sort ?? null, ...('title' in x ? { title: d.title } : {}) }] : [] }),
  }
}
