// '템플릿으로 저장' 단추 — 누르면 그 자리에서 이름을 적음 (캐러셀 편집 · 촬영 영상 편집 요청이 함께 씀)
import { useState } from 'react'
import { LayoutTemplate } from 'lucide-react'
import { useAction, useApp } from '../../lib/app'
import type { NewTemplate } from '../../lib/studio/templates'
import { Button } from '../ui'
import './Studio.css'

export function SaveTemplate({ label = '템플릿으로 저장', hint, words, disabled, make }: { label?: string; hint: string; /** 글도 담을지 고르게 할 때 그 글자 */ words?: string; disabled?: boolean; make: (name: string, words: boolean) => NewTemplate }) {
  const { api } = useApp()
  const { run, busy } = useAction()
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [keep, setKeep] = useState(false)
  const save = async () => {
    if (!name.trim() || busy) return
    if (await run(() => api.saveStudioTemplate(make(name.trim(), keep)), `'${name.trim()}' 템플릿을 저장했습니다.`)) { setOpen(false); setName(''); setKeep(false) }
  }
  if (!open) return <Button kind="outline" size="sm" disabled={disabled} onClick={() => setOpen(true)}><LayoutTemplate size={13} /> {label}</Button>
  return (
    <div className="st-save" role="group" aria-label={label}>
      <label>템플릿 이름<input className="input" autoFocus value={name} maxLength={60} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); void save() } }} /></label>
      {words && <label className="st-check"><input type="checkbox" checked={keep} onChange={e => setKeep(e.target.checked)} /> {words}</label>}
      <span className="rv-sub">{hint}</span>
      <span className="rv-more"><Button kind="primary" size="sm" disabled={busy || !name.trim()} onClick={() => void save()}>저장</Button><Button kind="outline" size="sm" disabled={busy} onClick={() => setOpen(false)}>닫기</Button></span>
    </div>
  )
}
