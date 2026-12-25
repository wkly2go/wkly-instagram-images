// '템플릿으로 저장' 단추 — 누르면 그 자리에서 이름을 적음 (캐러셀 편집 · 촬영 영상 편집 요청이 함께 씀)
//  - 새 템플릿으로 두거나, 내가 고칠 수 있는 템플릿을 골라 새 내용으로 바꿈
import { useMemo, useState } from 'react'
import { LayoutTemplate } from 'lucide-react'
import { useAction, useApp, useAsync } from '../../lib/app'
import { canRemoveTemplate, type NewTemplate, type Template } from '../../lib/studio/templates'
import { Button } from '../ui'
import './Studio.css'

/** texts = 고정할지 고를 글, picked = 처음부터 골라 둘 것 */
interface Props { label?: string; hint: string; kind: Template['kind']; series: Template['series']; texts?: { key: string; label: string; value: string }[]; picked?: string[]; disabled?: boolean; make: (name: string, keep: string[]) => NewTemplate }

export function SaveTemplate({ label = '템플릿으로 저장', disabled, ...rest }: Props) {
  const [open, setOpen] = useState(false)
  if (!open) return <Button kind="outline" size="sm" disabled={disabled} onClick={() => setOpen(true)}><LayoutTemplate size={13} /> {label}</Button>
  return <Form label={label} {...rest} close={() => setOpen(false)} />
}

function Form({ label, hint, kind, series, texts = [], picked = [], make, close }: Omit<Props, 'disabled'> & { close: () => void }) {
  const { api, me } = useApp()
  const { run, busy } = useAction()
  const { data: saved } = useAsync<Template[]>(() => api.studioTemplates(kind), [api, kind], [])
  const mine = useMemo(() => saved.filter(t => t.series === series && canRemoveTemplate(me, t)), [saved, series, me])
  const [to, setTo] = useState('')
  const [name, setName] = useState('')
  const [keep, setKeep] = useState(picked)
  const chosen = texts.filter(t => keep.includes(t.key)).map(t => t.key)
  const save = async () => {
    if (!name.trim() || busy) return
    const x = make(name.trim(), chosen)
    if (await run(() => (to ? api.updateStudioTemplate(to, x.name, x.body) : api.saveStudioTemplate(x)), to ? `'${x.name}' 템플릿을 새 내용으로 바꿨습니다.` : `'${x.name}' 템플릿을 저장했습니다.`)) close()
  }
  return (
    <div className="st-save" role="group" aria-label={label}>
      {mine.length > 0 && <label>저장할 곳<select className="select" value={to} onChange={e => { setTo(e.target.value); setName(mine.find(t => t.id === e.target.value)?.name ?? '') }}><option value="">새 템플릿</option>{mine.map(t => <option key={t.id} value={t.id}>'{t.name}' 바꾸기</option>)}</select></label>}
      <label>템플릿 이름<input className="input" autoFocus value={name} maxLength={60} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void save() } }} /></label>
      {texts.length > 0 && <fieldset className="st-fix">
        <legend>고정할 글 <span className="rv-sub">{chosen.length} / {texts.length}칸</span></legend>
        <span className="rv-sub">고른 글은 이 템플릿으로 만드는 콘텐츠마다 그대로 들어갑니다. 고르지 않은 칸은 비워 둡니다.</span>
        <span className="rv-more"><Button kind="outline" size="sm" onClick={() => setKeep(texts.map(t => t.key))}>모두 고르기</Button><Button kind="outline" size="sm" onClick={() => setKeep([])}>모두 빼기</Button></span>
        <div className="st-fixlist">{texts.map(t => <label key={t.key} className="st-check"><input type="checkbox" checked={keep.includes(t.key)} onChange={e => setKeep(e.target.checked ? [...keep, t.key] : keep.filter(k => k !== t.key))} /><span><b>{t.label}</b><span>{t.value.length > 60 ? `${t.value.slice(0, 60)}…` : t.value}</span></span></label>)}</div>
      </fieldset>}
      <span className="rv-sub">{to ? '이 템플릿으로 이미 만든 콘텐츠는 바뀌지 않습니다.' : hint}</span>
      <span className="rv-more"><Button kind="primary" size="sm" disabled={busy || !name.trim()} onClick={() => void save()}>{to ? '바꾸기' : '저장'}</Button><Button kind="outline" size="sm" disabled={busy} onClick={close}>닫기</Button></span>
    </div>
  )
}
