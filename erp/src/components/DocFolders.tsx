// 회사 자료실 폴더를 보던 화면에서 바로 정리 (2027-01-01 대표 '이상태에서 폴더이동하고 이름 바꾸고 폴더 새로 만들 수 있게 만들어')
//  - 폴더 = 묶음(표 company_doc_groups). 만들기 · 이름 · 자리 · 지우기는 관리자, 팀원은 자기가 올린 자료의 이름과 폴더만
//  - 누르는 즉시 저장하고 '되돌리기'를 띄운다. 자료 줄은 그대로라 공유 링크가 이어지고, 드라이브의 폴더와 파일 이름은 바뀌지 않는다
import { useRef, useState, type DragEvent, type HTMLAttributes, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Folder, FolderInput, GripVertical, Lock, Pencil, Trash2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { PLAN_CATEGORY, docsGrouped, docsOfTab, groupsOfTab, homeGroup, type CompanyDoc, type DocGroupRow, type DocTab } from '../lib/companyApi'
import { docsShown } from '../lib/companyPairs'
import { toDateKey } from '../lib/date'
import { addGroup, draftOf, draftProblem, draftSave, dropGroup, moveDoc, placeGroup, renameGroup, undoSave, type Draft } from '../lib/docArrange'
import './DocFolders.css'

type Blocks = readonly { group: DocGroupRow; docs: readonly CompanyDoc[] }[]
type Drag = { kind: 'doc'; doc: CompanyDoc } | { kind: 'folder'; id: string }
export interface DocMove { row: HTMLAttributes<HTMLElement> & { draggable?: boolean }; grip: ReactNode; pick: ReactNode; /** 이름을 바꾸는 중이면 이름 자리에 */ naming?: ReactNode; onName: () => void }
export type DocFolders = ReturnType<typeof useDocFolders>
const NEW = '+new'
/** 팀원이 보던 자료를 잠긴 폴더로 옮길 때 */
export const LOCK_SAY = '이 폴더는 잠긴 폴더입니다. 옮기면 직원에게 보이지 않고, 보낸 공유 링크도 꺼집니다. 드라이브에 저장된 사본은 지우지 않습니다. 옮길까요?'
const why = (e: unknown) => (e instanceof Error ? e.message : '저장하지 못했습니다.')

export function useDocFolders({ tab, admin, groups }: { tab: DocTab; admin: boolean; groups: DocGroupRow[] }) {
  const { api, bump, toast } = useApp()
  const [drag, setDrag] = useState<Drag | null>(null)
  const [over, setOver] = useState<{ id: string; after?: boolean } | null>(null)
  const [naming, setNaming] = useState<string | null>(null)
  const [making, setMaking] = useState<{ doc?: CompanyDoc } | null>(null)
  const [busy, setBusy] = useState(false)
  const lock = useRef(false)

  const work = async (go: () => Promise<boolean>): Promise<boolean> => {
    if (lock.current) return false
    lock.current = true; setBusy(true)
    try { return await go() } catch (e) { toast(why(e)); return false } finally { lock.current = false; setBusy(false) }
  }
  const undo = (back: () => Promise<void>) => () => void back().then(bump, e => toast(`되돌리지 못했습니다. ${why(e)}`))
  /** 저장 바로 앞에 다시 읽어 그 위에 바꾼다 — 그 사이 다른 사람이 바꾼 폴더 이름 · 차례를 덮지 않게 */
  const arrange = (change: (d: Draft, docs: CompanyDoc[]) => Draft, said: string) => work(async () => {
    const [all, rows] = await Promise.all([api.listCompanyDocs(), api.listDocGroups()])
    const now = groupsOfTab(rows, tab), docs = docsOfTab(docsShown(all), tab)
    const first = draftOf(docsGrouped(docs, toDateKey, now, true)), next = change(first, docs)
    const bad = draftProblem(next)
    if (bad) { toast(bad); return false }
    const save = draftSave(first, next, docs)
    if (!save) return true
    const back = undoSave(save, now, docs)
    await api.arrangeCompanyDocs(tab, save)
    bump(); toast(said, undo(() => api.arrangeCompanyDocs(tab, back)))
    return true
  })
  const patch = (d: CompanyDoc, v: Parameters<typeof api.patchCompanyDoc>[1], back: typeof v, said: string) => work(async () => {
    await api.patchCompanyDoc(d.id, v)
    bump(); toast(said, undo(() => api.patchCompanyDoc(d.id, back)))
    return true
  })
  const nameOf = (id: string) => groups.find(g => g.id === id)?.name ?? ''
  /** before: 그 자료 앞 · null 맨 뒤 · 안 주면 폴더 맨 위 */
  const moveTo = (d: CompanyDoc, to: string, before?: string | null, here?: string) => {
    if (!d.admin_only && groups.find(g => g.id === to)?.auto === PLAN_CATEGORY && !window.confirm(LOCK_SAY)) return
    const said = here === to ? '자료 자리를 옮겼습니다.' : `'${nameOf(to)}' 폴더로 옮겼습니다.`
    if (admin) return void arrange(x => moveDoc(x, d.id, to, before === undefined ? x.groups.find(g => g.id === to)?.docs.find(id => id !== d.id) ?? null : before), said)
    const g = groups.find(x => x.id === to)
    if (g) void patch(d, { group_id: g.auto === homeGroup(d) ? null : g.id, group_sort: null }, { group_id: d.group_id ?? null, group_sort: d.group_sort ?? null }, said)
  }
  const end = () => { setDrag(null); setOver(null) }
  const grab = (x: Drag, text: string) => ({
    onDragStart: (e: DragEvent) => { e.stopPropagation(); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', text); setDrag(x) },
    onDragEnd: end,
  })
  const hover = (e: DragEvent, id: string, after?: boolean) => { e.preventDefault(); e.stopPropagation(); e.dataTransfer.dropEffect = 'move'; if (over?.id !== id || over.after !== after) setOver({ id, after }) }

  return {
    busy, naming, making, nameOf,
    startNew: (doc?: CompanyDoc) => { setNaming(null); setMaking({ doc }) },
    stop: () => { setNaming(null); setMaking(null) },
    nameFolder: (id: string) => { setMaking(null); setNaming(id) },
    create: async (name: string) => {
      const id = crypto.randomUUID(), doc = making?.doc
      if (await arrange(d => { const x = renameGroup(addGroup(d, id), id, name); return doc ? moveDoc(x, doc.id, id) : x }, doc ? `'${name}' 폴더를 만들고 옮겼습니다.` : `'${name}' 폴더를 만들었습니다.`)) setMaking(null)
    },
    rename: async (id: string, name: string) => { if (await arrange(d => renameGroup(d, id, name), '폴더 이름을 바꿨습니다.')) setNaming(null) },
    place: (id: string, at: string, after: boolean) => void arrange(d => placeGroup(d, id, at, after), '폴더 자리를 옮겼습니다.'),
    remove: (g: DocGroupRow, n: number) => {
      if (window.confirm(`'${g.name}' 폴더를 지울까요?${n ? ` 안에 든 자료 ${n}개는 지워지지 않고 파일 형식에 맞는 기본 폴더로 돌아갑니다.` : ''}`)) void arrange((d, docs) => dropGroup(d, g.id, docs), '폴더를 지웠습니다.')
    },
    /** 폴더 머리줄: 끌어서 폴더 자리 옮기기 */
    handle: (id: string, on: boolean) => (on && naming !== id ? { draggable: true, ...grab({ kind: 'folder', id }, nameOf(id)) } : {}),
    /** 폴더 한 칸 전체: 여기에 놓으면 이 폴더로 */
    area: (id: string, blocks: Blocks): HTMLAttributes<HTMLElement> => {
      if (!drag || (!admin && groups.find(g => g.id === id)?.auto === PLAN_CATEGORY)) return {}
      const at = (x: string) => blocks.findIndex(b => b.group.id === x), after = drag.kind === 'folder' ? at(drag.id) < at(id) : undefined
      return {
        className: over?.id === id ? (after === undefined ? 'doc-into' : after ? 'doc-after' : 'doc-before') : drag.kind === 'folder' && drag.id === id ? 'doc-drag' : undefined,
        onDragOver: e => hover(e, id, after),
        onDrop: e => { e.preventDefault(); e.stopPropagation(); if (drag.kind === 'doc') moveTo(drag.doc, id); else if (drag.id !== id) void arrange(d => placeGroup(d, drag.id, id, !!after), '폴더 자리를 옮겼습니다.'); end() },
      }
    },
    /** 자료 한 줄 · 카드 한 장 */
    item: (d: CompanyDoc, blocks: Blocks, more: () => void): DocMove => {
      const b = blocks.find(x => x.docs.some(y => y.id === d.id)), here = b?.group.id ?? '', edit = naming === d.id
      const sortable = admin && drag?.kind === 'doc'
      return {
        row: {
          draggable: !edit, ...(edit ? {} : grab({ kind: 'doc', doc: d }, d.title)),
          className: drag?.kind === 'doc' && drag.doc.id === d.id ? 'doc-drag' : over?.id === d.id ? (over.after ? 'doc-after' : 'doc-before') : undefined,
          ...(sortable ? {
            onDragOver: e => { const r = e.currentTarget.getBoundingClientRect(); hover(e, d.id, e.currentTarget.tagName === 'TR' ? e.clientY > r.top + r.height / 2 : e.clientX > r.left + r.width / 2) },
            onDrop: e => {
              e.preventDefault(); e.stopPropagation()
              const list = b?.docs ?? [], next = over?.after ? list[list.findIndex(x => x.id === d.id) + 1]?.id ?? null : d.id
              if (drag.doc.id !== d.id && next !== drag.doc.id) moveTo(drag.doc, here, next, b?.docs.some(x => x.id === drag.doc.id) ? here : undefined)
              end()
            },
          } : {}),
        },
        grip: <GripVertical size={14} className="doc-grip" aria-hidden />,
        pick: <label className="icon-btn doc-pick" title="다른 폴더로 옮기기"><FolderInput size={15} />
          <select aria-label={`${d.title} 폴더 옮기기`} value={here} disabled={busy} onChange={e => { const to = e.target.value; if (to === NEW) { setNaming(null); setMaking({ doc: d }) } else if (to !== here) moveTo(d, to) }}>
            {groups.filter(g => admin || g.auto !== PLAN_CATEGORY).map(g => <option key={g.id} value={g.id}>{g.name}{g.id === here ? ' (지금 폴더)' : ''}</option>)}
            {admin && <option value={NEW}>새 폴더를 만들어 옮기기</option>}
          </select></label>,
        onName: () => { setMaking(null); setNaming(d.id) },
        naming: edit ? <NameEdit value={d.title} label="자료 이름" max={120} busy={busy} onCancel={() => setNaming(null)} onMore={() => { setNaming(null); more() }}
          onSave={async title => { if (title === d.title || await patch(d, { title }, { title: d.title }, '이름을 바꿨습니다.')) setNaming(null) }} /> : undefined,
      }
    },
  }
}

function NameEdit({ value = '', label, max, busy, save = '저장', hint, onSave, onCancel, onMore }: { value?: string; label: string; max: number; busy: boolean; save?: string; hint?: string; onSave: (v: string) => void; onCancel: () => void; onMore?: () => void }) {
  const [v, setV] = useState(value)
  const name = v.trim()
  return (
    <form className="doc-naming" onSubmit={e => { e.preventDefault(); if (name && !busy) onSave(name) }}
      onKeyDown={e => { if (e.key === 'Escape' && !e.nativeEvent.isComposing) { e.preventDefault(); e.stopPropagation(); onCancel() } }}>
      <input className="input" value={v} maxLength={max} aria-label={label} placeholder={hint} autoFocus onFocus={e => e.target.select()} onChange={e => setV(e.target.value)} />
      <button type="submit" className="btn btn-blue btn-sm" disabled={busy || !name}>{busy ? '저장 중' : save}</button>
      <button type="button" className="btn btn-sm" onClick={onCancel}>취소</button>
      {onMore && <button type="button" className="btn btn-sm" title="분류 · 회사 · 메모 · 파일 바꾸기" onClick={onMore}>자세히 고치기</button>}
    </form>
  )
}

/** 맨 위에 생기는 새 폴더 줄 */
export function DocFolderNew({ fold }: { fold: DocFolders }) {
  return <div className="doc-fold"><Folder size={15} /><NameEdit label="새 폴더 이름" hint={fold.making?.doc ? '새 폴더 이름 (자료가 이 폴더로 옮겨집니다)' : '새 폴더 이름 (예: 외부 제출용)'} max={40} busy={fold.busy} save="만들기" onSave={n => void fold.create(n)} onCancel={fold.stop} /></div>
}

export function DocFolderHead({ fold, group, count, shown, editable, lock, children }: { fold: DocFolders; group: DocGroupRow; count: number; /** 보이는 폴더 차례 */ shown: string[]; editable: boolean; /** 승인받아야 여는 폴더 */ lock?: boolean; children?: ReactNode }) {
  const i = shown.indexOf(group.id), n = group.name
  if (fold.naming === group.id) return <div className="doc-fold"><Folder size={15} /><NameEdit value={n} label="폴더 이름" max={40} busy={fold.busy} onCancel={fold.stop} onSave={v => (v === n ? fold.stop() : void fold.rename(group.id, v))} /></div>
  return (
    <div className="doc-fold">
      {editable && <GripVertical size={14} className="doc-grip" aria-hidden />}{lock ? <Lock size={15} /> : <Folder size={15} />}<b>{n}</b> <i>{lock && !editable ? '승인 필요' : count}</i>
      {children}
      {editable && <span className="doc-fold-tools">
        <button type="button" className="icon-btn" title="폴더를 위로" aria-label={`${n} 폴더를 위로`} disabled={fold.busy || i <= 0} onClick={() => fold.place(group.id, shown[i - 1], false)}><ArrowUp size={15} /></button>
        <button type="button" className="icon-btn" title="폴더를 아래로" aria-label={`${n} 폴더를 아래로`} disabled={fold.busy || i >= shown.length - 1} onClick={() => fold.place(group.id, shown[i + 1], true)}><ArrowDown size={15} /></button>
        <button type="button" className="icon-btn" title="폴더 이름 바꾸기" aria-label={`${n} 폴더 이름 바꾸기`} onClick={() => fold.nameFolder(group.id)}><Pencil size={14} /></button>
        <button type="button" className="icon-btn" title={group.auto ? '새 파일이 저절로 모이는 기본 폴더라 지울 수 없습니다' : '폴더 지우기 (자료는 남습니다)'} aria-label={`${n} 폴더 지우기`} disabled={fold.busy || !!group.auto} onClick={() => fold.remove(group, count)}><Trash2 size={14} /></button>
      </span>}
    </div>
  )
}
