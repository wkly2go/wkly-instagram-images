// 표로 여러 개 만들기 (템플릿 고르기 화면 안): 표 복사 → 시트에서 채우기 → 붙여넣기 → 확인하고 만들기 (2026-12-23)
import { useMemo, useRef, useState } from 'react'
import { ArrowLeft, Copy, Plus } from 'lucide-react'
import { useAction, useApp } from '../../lib/app'
import { useRouter } from '../../lib/router'
import type { ClassicKey } from '../../lib/studio/classicModel'
import { missing, type StudioDoc } from '../../lib/studio/model'
import type { Pictures } from '../../lib/studio/pictures'
import { readSheet, SHEET_MAX, sheetLines, sheetText } from '../../lib/studio/sheet'
import { Button } from '../ui'
import { PageCanvas } from './PageCanvas'

const NONE: Pictures = {}
export function TemplateTable({ series, name, doc, week, today, close, done }: { series: ClassicKey; name: string; doc: StudioDoc; week: string; today: string; close: () => void; /** 만든 뒤 갈 목록 */ done: string }) {
  const { api, toast } = useApp()
  const { navigate } = useRouter()
  const { run, busy } = useAction()
  const [count, setCount] = useState(3)
  const [text, setText] = useState('')
  const [shown, setShown] = useState(false)
  const read = useMemo(() => readSheet(series, doc, text, today), [series, doc, text, today])
  const bad = read.posts.some(p => p.problems.length)
  // 만들다 끊기면 다시 눌러도 이미 만든 것은 건너뜀
  const made = useRef<{ of: string; ids: number }>({ of: '', ids: 0 })
  const make = async () => {
    if (made.current.of !== text) made.current = { of: text, ids: 0 }
    const ok = await run(async () => {
      while (made.current.ids < read.posts.length) {
        const p = read.posts[made.current.ids]
        await api.saveStudio({ id: crypto.randomUUID(), revision: 0, series, week, doc: p.doc, title: p.title })
        made.current.ids++
      }
    }, `콘텐츠 ${read.posts.length}개를 만들었습니다. 하나씩 열어 사진을 넣어 주세요.`)
    if (ok) navigate(done)
  }
  const table = sheetText(series, doc, count)
  const copy = async () => { try { await navigator.clipboard.writeText(table); toast('표를 복사했습니다. 빈 시트의 첫 칸에 붙여넣으세요.') } catch { setShown(true); toast('저절로 복사하지 못했습니다. 아래 표를 모두 골라 복사해 주세요.') } }
  return (
    <section className="st-table" aria-label="표로 여러 개 만들기">
      <header><button type="button" className="icon-btn" aria-label="템플릿 고르기로" onClick={close}><ArrowLeft size={18} /></button><h2>표로 여러 개 만들기</h2><span className="rv-sub">{name}</span></header>
      <ol>
        <li><h3>1. 표 복사하기</h3>
          <p>콘텐츠 하나가 한 열입니다. 적을 칸은 {sheetLines(series, doc).length}줄{doc.fixed?.length ? `이고, 고정한 글 ${doc.fixed.length}칸은 저절로 들어갑니다` : '입니다'}.</p>
          <span className="rv-more"><label className="st-count">만들 개수<select className="select" value={count} onChange={e => setCount(Number(e.target.value))}>{Array.from({ length: SHEET_MAX }, (_, i) => <option key={i} value={i + 1}>{i + 1}개</option>)}</select></label><Button kind="primary" size="sm" onClick={() => void copy()}><Copy size={13} /> 표 복사</Button></span>
          {shown && <textarea className="input" rows={6} readOnly aria-label="복사할 표" value={table} onFocus={e => e.target.select()} />}
        </li>
        <li><h3>2. 시트에서 채우고 붙여넣기</h3>
          <p>구글 시트나 엑셀에서 콘텐츠 열을 채운 뒤, 맨 왼쪽 '칸' 열부터 끝까지 모두 복사해 여기에 붙여넣으세요.</p>
          <textarea className="input" rows={6} aria-label="채운 표 붙여넣기" placeholder="여기에 붙여넣기" value={text} onChange={e => setText(e.target.value)} />
        </li>
        {(read.error || read.posts.length > 0) && <li><h3>3. 확인하고 만들기</h3>
          {read.error && <p className="st-note" role="alert">{read.error}</p>}
          {read.unknown.length > 0 && <p className="st-note" role="alert">이 템플릿에 없는 줄은 넣지 않습니다: {read.unknown.slice(0, 5).join(', ')}{read.unknown.length > 5 ? ` 외 ${read.unknown.length - 5}줄` : ''}</p>}
          {read.posts.length > 0 && <>
            <ul className="st-tgrid">{read.posts.map((p, i) => { const left = missing(series, p.doc).length; return (
              <li key={i}><div className="st-card st-made">
                <span className="st-cover"><PageCanvas series={series} doc={p.doc} pics={NONE} page={0} width={360} wait={200} label={`${p.title} 표지`} /></span>
                <span className="st-info"><b>{p.title}</b>{p.problems.length ? p.problems.map(x => <span key={x} className="st-bad">{x}</span>) : <span className="rv-sub">{left ? `더 채울 장 ${left}곳` : '글을 모두 채웠습니다'}</span>}</span>
              </div></li>) })}</ul>
            <span className="rv-more"><Button kind="primary" disabled={busy || bad} onClick={() => void make()}><Plus size={14} /> {read.posts.length}개 만들기</Button><span className="rv-sub">{bad ? '표에서 표시된 칸을 고쳐 다시 붙여넣어 주세요.' : '검수로 보내지는 않습니다. 사진과 지도 자리는 만든 뒤에 넣습니다.'}</span></span>
          </>}
        </li>}
      </ol>
    </section>
  )
}
