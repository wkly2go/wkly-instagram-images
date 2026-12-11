// 슬라이드 넣기 창 (2026-12-11 대표 '텍스트 입력을 쉽게 할 수 있도록 슬라이드 페이지 삽입 세팅')
//  - 틀 고르기(회의록 · 제목 + 본문 · 제목 · 두 칸 · 사진 + 설명 · 빈 슬라이드) → 칸에 글을 적고 넣으면 글 상자가 놓인 슬라이드가 생김
//  - '개요로 여러 장': 글을 붙여 넣으면 빈 줄 · '#' 줄마다 한 장
//  - 넣을 자리: 지금 슬라이드 뒤 / 맨 끝
import { useMemo, useState } from 'react'
import { X } from 'lucide-react'
import { SLIDE_LAYOUTS, outlineToSlides, type SlideFields, type SlideLayout, type SlideSpec } from '../lib/slideMaker'
import { PAGE_SIZES, type PageKind } from '../lib/boardPages'

const today = () => {
  const d = new Date(Date.now() + 9 * 3600_000)
  return `${d.getUTCFullYear()}.${String(d.getUTCMonth() + 1).padStart(2, '0')}.${String(d.getUTCDate()).padStart(2, '0')}`
}

/** 틀마다 그림 미리보기 (작은 상자) */
function Thumb({ id }: { id: SlideLayout }) {
  const bar = (x: number, y: number, w: number, h = 4, c = 'var(--ink-mid)') => <rect x={x} y={y} width={w} height={h} rx={1} fill={c} />
  return (
    <svg viewBox="0 0 96 54" aria-hidden="true" className="slide-thumb">
      <rect x={0.5} y={0.5} width={95} height={53} fill="var(--nm-face)" stroke="var(--fx-stroke)" />
      {id === 'title' && <>{bar(18, 20, 60, 6, 'var(--ink-strong)')}{bar(30, 31, 36, 3)}</>}
      {id === 'titleBody' && <>{bar(8, 8, 46, 5, 'var(--ink-strong)')}{bar(8, 16, 80, 1)}{bar(8, 22, 60, 3)}{bar(8, 29, 70, 3)}{bar(8, 36, 52, 3)}</>}
      {id === 'twoCol' && <>{bar(8, 8, 46, 5, 'var(--ink-strong)')}{bar(8, 20, 34, 3)}{bar(8, 27, 30, 3)}{bar(47, 18, 1, 28, 'var(--ink-soft)')}{bar(54, 20, 34, 3)}{bar(54, 27, 28, 3)}</>}
      {id === 'imageText' && <>{bar(8, 8, 46, 5, 'var(--ink-strong)')}<rect x={8} y={18} width={44} height={28} fill="none" stroke="var(--ink-mid)" strokeDasharray="2 2" />{bar(58, 20, 30, 3)}{bar(58, 27, 26, 3)}</>}
      {id === 'meeting' && <>{bar(8, 6, 40, 5, 'var(--ink-strong)')}{bar(8, 13, 70, 2)}<rect x={8} y={19} width={38} height={16} fill="var(--ink-soft)" /><rect x={50} y={19} width={38} height={16} fill="var(--ink-soft)" /><rect x={8} y={38} width={80} height={10} fill="var(--ink-soft)" /></>}
    </svg>
  )
}

export function SlideInsert({ onInsert, onClose, hasCurrent, defaultKind }: {
  onInsert: (specs: SlideSpec[], kind: PageKind, after: 'current' | 'end') => void
  onClose: () => void
  /** 지금 보고 있는 슬라이드가 있으면 '지금 슬라이드 뒤' 를 고를 수 있음 */
  hasCurrent: boolean
  defaultKind: PageKind
}) {
  const [mode, setMode] = useState<'one' | 'outline'>('one')
  const [layout, setLayout] = useState<SlideLayout>('meeting')
  const [kind, setKind] = useState<PageKind>(defaultKind)
  const [after, setAfter] = useState<'current' | 'end'>(hasCurrent ? 'current' : 'end')
  const [f, setF] = useState<SlideFields>({ when: today() })
  const [outline, setOutline] = useState('')
  const set = (k: keyof SlideFields) => (e: { target: { value: string } }) => setF(v => ({ ...v, [k]: e.target.value }))
  const outlineSpecs = useMemo(() => (mode === 'outline' ? outlineToSlides(outline, kind) : []), [mode, outline, kind])

  const submit = () => {
    if (mode === 'outline') {
      if (!outlineSpecs.length) return
      onInsert(outlineSpecs, kind, after)
    } else onInsert([{ layout, fields: f }], kind, after)
  }
  const area = (k: keyof SlideFields, label: string, ph: string, rows = 4) => (
    <label className="slide-field">
      <span>{label}</span>
      <textarea className="input" rows={rows} value={f[k] ?? ''} onChange={set(k)} placeholder={ph} />
    </label>
  )
  const line = (k: keyof SlideFields, label: string, ph: string) => (
    <label className="slide-field">
      <span>{label}</span>
      <input className="input" value={f[k] ?? ''} onChange={set(k)} placeholder={ph} />
    </label>
  )

  return (
    <div className="slide-insert" role="dialog" aria-label="슬라이드 넣기" onKeyDown={e => { if (e.key === 'Escape') onClose(); if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit() }}>
      <div className="slide-insert-head">
        <b>슬라이드 넣기</b>
        <span className="slide-tabs" role="tablist">
          <button type="button" role="tab" aria-selected={mode === 'one'} className={mode === 'one' ? 'on' : ''} onClick={() => setMode('one')}>틀 골라 한 장</button>
          <button type="button" role="tab" aria-selected={mode === 'outline'} className={mode === 'outline' ? 'on' : ''} onClick={() => setMode('outline')}>개요로 여러 장</button>
        </span>
        <button type="button" className="icon-btn" onClick={onClose} title="닫기" aria-label="닫기"><X size={14} /></button>
      </div>
      {mode === 'one' ? (
        <div className="slide-insert-body">
          <div className="slide-layouts" role="radiogroup" aria-label="슬라이드 틀">
            {SLIDE_LAYOUTS.map(l => (
              <button key={l.id} type="button" role="radio" aria-checked={layout === l.id} className={`slide-layout${layout === l.id ? ' on' : ''}`} onClick={() => setLayout(l.id)} title={l.hint}>
                <Thumb id={l.id} />
                <span>{l.name}</span>
              </button>
            ))}
          </div>
          <div className="slide-fields">
            {layout === 'meeting' && <>
              {line('title', '회의 이름', '예: 하이브 연말 파티 2차 협의')}
              <div className="slide-row">{line('when', '일시', '2026.12.11 14:00')}{line('where', '장소', '본사 회의실 · 화상')}</div>
              {line('who', '참석', '박기호, 김동은, 거래처 담당자')}
              {area('agenda', '안건 · 논의 (한 줄에 하나)', '포토월 위치\n예산 조정')}
              {area('decisions', '결정 사항', '포토월은 입구 왼쪽\n견적 2차안으로 진행')}
              {area('todos', '할 일 (담당 · 기한)', '도면 수정 — 김동은 · 12/13\n견적서 발송 — 박기호 · 12/12', 3)}
            </>}
            {(layout === 'title') && <>{line('title', '제목', '발표 제목')}{line('subtitle', '부제', '날짜 · 회사 · 발표자')}</>}
            {(layout === 'titleBody' || layout === 'imageText') && <>{line('title', '제목', '슬라이드 제목')}{area('body', '본문 (한 줄에 하나 · 글머리는 저절로)', '첫째 내용\n둘째 내용', 6)}</>}
            {layout === 'twoCol' && <>{line('title', '제목', '슬라이드 제목')}<div className="slide-row">{area('left', '왼쪽', '왼쪽 내용', 6)}{area('right', '오른쪽', '오른쪽 내용', 6)}</div></>}
            {layout === 'blank' && <p className="t-cap">빈 슬라이드를 넣습니다. 넣은 뒤 아래 도구 막대의 글(T)로 바로 적을 수 있습니다.</p>}
            <p className="t-cap">비워 둔 칸은 '제목을 입력하세요' 같은 글 상자로 들어갑니다 — 슬라이드에서 두 번 누르면 바로 고칩니다.</p>
          </div>
        </div>
      ) : (
        <div className="slide-insert-body outline">
          <label className="slide-field">
            <span>회의 메모 · 개요를 붙여 넣으세요 — 빈 줄이나 '#' 로 시작하는 줄마다 한 장, 첫 줄이 제목</span>
            <textarea className="input" rows={12} value={outline} onChange={e => setOutline(e.target.value)} placeholder={'# 1. 지난 회의 확인\n도면 1차 수정 완료\n견적 회신 대기\n\n# 2. 오늘 안건\n포토월 위치\n일정 조정'} autoFocus />
          </label>
          <p className="t-cap">{outlineSpecs.length ? `슬라이드 ${outlineSpecs.length}장이 생깁니다 — 본문이 길면 다음 장으로 이어집니다(계속).` : '글을 넣으면 몇 장이 생기는지 보여 줍니다.'}</p>
        </div>
      )}
      <div className="slide-insert-foot">
        <label>크기 <select value={kind} onChange={e => setKind(e.target.value as PageKind)}>{(Object.keys(PAGE_SIZES) as PageKind[]).map(k => <option key={k} value={k}>{PAGE_SIZES[k].label}</option>)}</select></label>
        <label>자리 <select value={after} onChange={e => setAfter(e.target.value as 'current' | 'end')}>{hasCurrent && <option value="current">지금 슬라이드 뒤</option>}<option value="end">맨 끝</option></select></label>
        <span className="slide-gap" />
        <button type="button" className="btn btn-ghost btn-sm" onClick={onClose}>닫기</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={submit} disabled={mode === 'outline' && !outlineSpecs.length} title="Ctrl+Enter">{mode === 'outline' ? `${outlineSpecs.length || ''}장 넣기` : '슬라이드 넣기'}</button>
      </div>
    </div>
  )
}
