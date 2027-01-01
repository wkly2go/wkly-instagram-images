// 회사 자료실 › 묶음 정리 (2026-12-31 대표 '묶음 구성과 이름을 변경할 수 있도록 만들어')
//  - 묶음 만들기 · 이름 · 순서 · 지우기, 카드 이름 · 옮기기 · 차례. 저장을 눌러야 바뀌고 자료 줄은 그대로라 공유 링크가 이어진다
import { useState, type DragEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Lock, Plus, Trash2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { PLAN_CATEGORY, docsGrouped, type CompanyDoc, type DocGroupRow, type DocTab } from '../lib/companyApi'
import { toDateKey } from '../lib/date'
import { addGroup, draftOf, draftProblem, draftSave, dropGroup, moveDoc, renameGroup, stepDoc, stepGroup } from '../lib/docArrange'
import { LOCK_SAY } from './DocFolders'
import { DocCover } from './DocViewer'
import { SectionHead } from './ui'
import './DocArrange.css'

export default function DocArrange({ tab, name, docs, groups, onClose }: { tab: DocTab; name: string; docs: CompanyDoc[]; groups: DocGroupRow[]; onClose: () => void }) {
  const { api, bump, toast } = useApp()
  // 여는 순간의 목록을 붙들어 둔다 — 정리하는 사이 다른 사람이 올린 자료는 건드리지 않는다
  const [all] = useState(docs)
  const [first] = useState(() => draftOf(docsGrouped(docs, toDateKey, groups, true)))
  const [d, setD] = useState(first)
  const [busy, setBusy] = useState(false)
  const [drag, setDrag] = useState<string | null>(null), [over, setOver] = useState('')
  const bad = draftProblem(d), save = draftSave(first, d, all)
  const close = () => { if (!save || window.confirm('바꾼 내용을 저장하지 않고 나갈까요?')) onClose() }
  const send = async () => {
    if (!save || bad) return
    const box = groups.find(g => g.auto === PLAN_CATEGORY)?.id
    if (save.docs.some(x => x.group_id === box && box && all.some(a => a.id === x.id && !a.admin_only && a.group_id !== box)) && !window.confirm(LOCK_SAY)) return
    setBusy(true)
    try { await api.arrangeCompanyDocs(tab, save); toast('폴더와 이름을 저장했습니다.'); bump(); onClose() }
    catch (e) { toast(e instanceof Error ? e.message : '저장하지 못했습니다.') } finally { setBusy(false) }
  }
  const drop = (to: string, before: string | null) => (e: DragEvent) => { if (!drag) return; e.preventDefault(); e.stopPropagation(); setD(p => moveDoc(p, drag, to, before)); setDrag(null); setOver('') }
  const enter = (key: string) => (e: DragEvent) => { if (!drag) return; e.preventDefault(); e.stopPropagation(); if (over !== key) setOver(key) }

  return (
    <section className="section doc-arr" aria-label={`${name} 폴더 정리`} data-no-fold>
      <SectionHead title="한꺼번에 정리" right={<button type="button" className="btn btn-sm" onClick={() => setD(p => addGroup(p, crypto.randomUUID()))}><Plus size={13} /> 새 폴더</button>} />
      <p className="doc-arr-how">이름은 칸에서 바로 고칩니다. 카드는 끌어다 놓거나 ‘폴더’ 칸에서 골라 옮깁니다. 저장을 눌러야 바뀌고, 이미 보낸 공유 링크는 그대로 열립니다.</p>
      {d.groups.map((g, gi) => (
        <section key={g.id} className={`doc-group${over === g.id ? ' over' : ''}`} aria-label={g.name || '새 폴더'} onDragOver={enter(g.id)} onDrop={drop(g.id, null)}>
          <div className="doc-group-h doc-arr-h">
            <input className="input" value={g.name} maxLength={40} aria-label="폴더 이름" placeholder="폴더 이름 (예: 외부 제출용)" autoFocus={!g.auto && !g.name} onChange={e => setD(p => renameGroup(p, g.id, e.target.value))} />
            <span>{g.docs.length}</span>
            <button type="button" className="icon-btn" title="폴더를 위로" aria-label={`${g.name} 폴더를 위로`} disabled={!gi} onClick={() => setD(p => stepGroup(p, g.id, -1))}><ArrowUp size={15} /></button>
            <button type="button" className="icon-btn" title="폴더를 아래로" aria-label={`${g.name} 폴더를 아래로`} disabled={gi === d.groups.length - 1} onClick={() => setD(p => stepGroup(p, g.id, 1))}><ArrowDown size={15} /></button>
            {!g.auto && <button type="button" className="icon-btn" title="폴더 지우기 (자료는 남습니다)" aria-label={`${g.name} 폴더 지우기`} onClick={() => setD(p => dropGroup(p, g.id, all))}><Trash2 size={14} /></button>}
          </div>
          {!g.docs.length ? <p className="doc-arr-none">{g.auto ? `비어 있어 자료실에는 보이지 않습니다. 새로 올린 ${g.auto === 'PDF' ? 'PDF' : g.auto === '문서 파일' ? '문서' : g.auto === '사업계획서' ? '사업계획서' : '효과 버전'} 파일이 여기로 들어옵니다.` : '카드를 여기로 끌어다 놓거나, 카드의 ‘폴더’ 칸에서 이 폴더를 고르세요.'}</p>
            : <div className={`doc-cards${g.docs.length > 2 ? ' fill' : ''}`}>{g.docs.map((id, i) => {
              const doc = all.find(x => x.id === id)!, title = d.titles[id] ?? doc.title
              return (
                <article key={id} className={`doc-card${drag === id ? ' drag' : ''}${over === id ? ' over' : ''}`} onDragOver={enter(id)} onDrop={drop(g.id, id)}>
                  <div className="doc-arr-grip" draggable title="끌어서 옮기기" onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', title); setDrag(id) }} onDragEnd={() => { setDrag(null); setOver('') }}><DocCover doc={doc} /></div>
                  <div className="doc-card-body">
                    <label className="doc-arr-f"><span>이름{doc.admin_only && <em><Lock size={11} /> 관리자만</em>}</span><textarea className="input" rows={2} value={title} maxLength={120} onChange={e => { const t = e.target.value.replace(/\n/g, ' '); setD(p => ({ ...p, titles: { ...p.titles, [id]: t } })) }} /></label>
                    <div className="doc-arr-move">
                      <label className="doc-arr-f"><span>폴더</span><select className="input" value={g.id} onChange={e => setD(p => moveDoc(p, id, e.target.value))}>{d.groups.map(x => <option key={x.id} value={x.id}>{x.name || '새 폴더'}</option>)}</select></label>
                      <button type="button" className="icon-btn" title="앞으로" aria-label={`${title} 앞으로`} disabled={!i} onClick={() => setD(p => stepDoc(p, id, -1))}><ArrowLeft size={15} /></button>
                      <button type="button" className="icon-btn" title="뒤로" aria-label={`${title} 뒤로`} disabled={i === g.docs.length - 1} onClick={() => setD(p => stepDoc(p, id, 1))}><ArrowRight size={15} /></button>
                    </div>
                  </div>
                </article>
              )
            })}</div>}
        </section>
      ))}
      <div className="doc-arr-bar">
        <span role="status" className={bad ? 't-red' : undefined}>{bad ?? (save ? '아직 저장하지 않은 변경이 있습니다.' : '바꾼 것이 없습니다.')}</span>
        <button type="button" className="btn" disabled={busy} onClick={close}>{save ? '취소' : '닫기'}</button>
        <button type="button" className="btn btn-blue" disabled={busy || !save || !!bad} onClick={() => void send()}>{busy ? '저장 중' : '저장'}</button>
      </div>
    </section>
  )
}
