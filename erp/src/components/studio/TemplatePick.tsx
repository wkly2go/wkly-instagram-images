// 캐러셀 템플릿 고르기 (/review?m=carousel&pick=1): 기본 네 가지와 저장한 것을 보고 골라 그 모양으로 시작 (2026-12-23)
import { useRef, useState } from 'react'
import { ArrowLeft, Pencil, Plus, Table2, Trash2 } from 'lucide-react'
import { useAction, useApp, useAsync } from '../../lib/app'
import { useRouter } from '../../lib/router'
import { docFromTemplate, STARTERS, starterDoc } from '../../lib/studio/classicModel'
import { CARRY, CLASSIC, defaultTitle, pageCount, pageName, seriesOf, type StudioDoc } from '../../lib/studio/model'
import type { Pictures } from '../../lib/studio/pictures'
import { canRemoveTemplate, type CarouselTemplate } from '../../lib/studio/templates'
import { ask, askText } from '../Ask'
import { Button, ViewTabs } from '../ui'
import { PageCanvas } from './PageCanvas'
import { TemplateTable } from './TemplateTable'

type Series = CarouselTemplate['series']
interface Choice { id: string; series: Series; name: string; doc: StudioDoc; saved?: CarouselTemplate }
const NONE: Pictures = {}
const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)

export function TemplatePick({ week, back }: { week: string; back: string }) {
  const { api, me, version, profiles } = useApp()
  const { navigate } = useRouter()
  const { run, busy } = useAction()
  const { data: saved, loading, error, reload } = useAsync(() => api.studioTemplates('carousel'), [api, version], [] as CarouselTemplate[])
  const [basics] = useState<Choice[]>(() => STARTERS.map(s => ({ id: s.id, series: s.series, name: s.name, doc: starterDoc(s, today()) })))
  const [only, setOnly] = useState<Series | '전체'>('전체')
  const [find, setFind] = useState('')
  const [table, setTable] = useState(false)
  const [at, setAt] = useState<string>(basics[0].id)
  // 좁은 화면에서는 고른 것이 목록 위에 보이니 그쪽으로 옮겨 줌
  const show = useRef<HTMLElement>(null)
  const choose = (id: string) => { setAt(id); show.current?.scrollIntoView({ block: 'nearest' }) }
  const mine: Choice[] = saved.map(t => ({ id: t.id, series: t.series, name: t.name, doc: t.body, saved: t }))
  const fits = (c: Choice) => (only === '전체' || c.series === only) && `${c.name} ${seriesOf(c.series).name}`.toLowerCase().includes(find.trim().toLowerCase())
  const groups = [{ name: '저장한 템플릿', list: mine.filter(fits) }, { name: '기본 템플릿', list: basics.filter(fits) }]
  const shown = groups.flatMap(g => g.list), pick = shown.find(c => c.id === at) ?? shown[0] ?? basics[0]
  const count = pageCount(pick.series, pick.doc)

  const make = async () => {
    const doc = pick.saved ? docFromTemplate(pick.series, pick.doc, today()) : pick.doc, id = crypto.randomUUID()
    if (await run(() => api.saveStudio({ id, revision: 0, series: pick.series, week, doc, title: defaultTitle(pick.series, doc) }))) navigate(`${CARRY}&edit=${id}`)
  }
  const rename = async (t: CarouselTemplate) => {
    const name = (await askText('템플릿 이름', t.name))?.trim()
    if (name && name !== t.name) await run(() => api.updateStudioTemplate(t.id, name), '이름을 바꿨습니다.')
  }
  const remove = async (t: CarouselTemplate) => {
    if (await ask(`'${t.name}' 템플릿을 지울까요? 이 템플릿으로 이미 만든 콘텐츠는 그대로 있고, '드랍한 게시물'에서 되살릴 수 있습니다.`)) await run(() => api.removeStudioTemplate(t.id), '템플릿을 지웠습니다.')
  }
  if (table) return <TemplateTable series={pick.series} name={pick.name} doc={pick.doc} week={week} today={today()} close={() => setTable(false)} done={back} />
  return (
    <section className="st-pick-view" aria-label="템플릿 고르기">
      <header>
        <button type="button" className="icon-btn" aria-label="목록으로" onClick={() => navigate(back)}><ArrowLeft size={18} /></button>
        <h2>템플릿 고르기</h2>
        <input className="input" type="search" aria-label="템플릿 찾기" placeholder="이름으로 찾기" value={find} onChange={e => setFind(e.target.value)} />
      </header>
      <ViewTabs label="시리즈" active={only} onPick={setOnly} items={[{ key: '전체' as const, label: '전체' }, ...CLASSIC.map(s => ({ key: s.key, label: s.name }))]} />
      <div className="st-pick-two">
        <div className="st-pick-list">
          {groups.map(g => (
            <section key={g.name}>
              <h3>{g.name}</h3>
              {g.name === '저장한 템플릿' && error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
                : !g.list.length ? <p className="rv-sub">{loading ? '불러오는 중' : find.trim() || g.name === '기본 템플릿' ? '맞는 템플릿이 없습니다.' : "아직 없습니다. 만든 게시물을 열고 '템플릿으로 저장'을 누르면 여기에 모입니다."}</p>
                : <ul className="st-tgrid">{g.list.map(c => (
                  <li key={c.id}><button type="button" className="st-card" aria-pressed={c.id === pick.id} onClick={() => choose(c.id)}>
                    <span className="st-cover"><PageCanvas series={c.series} doc={c.doc} pics={NONE} page={0} width={360} label={`${c.name} 표지`} /></span>
                    <span className="st-info"><b>{c.name}</b><span className="rv-sub"><span>{seriesOf(c.series).name}</span> · <span>{pageCount(c.series, c.doc)}장</span></span></span>
                  </button></li>
                ))}</ul>}
            </section>
          ))}
        </div>
        <aside ref={show} className="st-pick-show" aria-label="고른 템플릿">
          <h3>{pick.name}</h3>
          <p className="rv-sub"><span>{seriesOf(pick.series).name}</span> · <span>{count}장</span>{!!pick.doc.fixed?.length && <> · <span>고정한 글 {pick.doc.fixed.length}칸</span></>}{pick.saved && profiles.find(p => p.id === pick.saved!.created_by) && <> · <span>{profiles.find(p => p.id === pick.saved!.created_by)!.name} 저장</span></>}</p>
          <span className="rv-more">
            <Button kind="primary" disabled={busy} onClick={() => void make()}><Plus size={14} /> 이 템플릿으로 만들기</Button>
            {pick.series !== 'free' && <Button kind="outline" disabled={busy} onClick={() => setTable(true)}><Table2 size={14} /> 표로 여러 개 만들기</Button>}
            {pick.saved && canRemoveTemplate(me, pick.saved) && <Button kind="outline" disabled={busy} onClick={() => void rename(pick.saved!)}><Pencil size={14} /> 이름 바꾸기</Button>}
            {pick.saved && canRemoveTemplate(me, pick.saved) && <Button kind="outline" disabled={busy} onClick={() => void remove(pick.saved!)}><Trash2 size={14} /> 지우기</Button>}
          </span>
          <ol className="st-tpages">{Array.from({ length: count }, (_, n) => <li key={`${pick.id}-${n}`}><PageCanvas series={pick.series} doc={pick.doc} pics={NONE} page={n} width={240} label={`${n + 1}번째 장`} /><span className="rv-sub">{n + 1}. {pageName(pick.series, pick.doc, n)}</span></li>)}</ol>
        </aside>
      </div>
    </section>
  )
}
