// 제작 › 디자인 가이드: 확정한 디자인을 그림으로 보고, 예전 디자인으로 남은 편을 바꾸는 곳 (2027-01-02 대표). 글과 값은 lib/studio/design.ts 에서만
import { useEffect, useMemo, useRef, useState } from 'react'
import { useAction, useApp, useAsync } from '../../lib/app'
import type { Review } from '../../lib/contentReview'
import { Link, useRouter } from '../../lib/router'
import { starterDoc, STARTERS } from '../../lib/studio/classicModel'
import { COLORS, GRID, PARTS, REEL_SAMPLES, SHOW, SPACE, TYPE, USE, type Flaw } from '../../lib/studio/design'
import { defaultTitle, pageName, seriesOf, slotsOf, weekOf, type SeriesKey, type StudioDoc } from '../../lib/studio/model'
import { loadPictures, type Pictures } from '../../lib/studio/pictures'
import { drawCover, loadReelArt } from '../../lib/studio/reelDraw'
import type { ReelPlan } from '../../lib/studio/reelEdit'
import { designOf, restyle } from '../../lib/studio/restyle'
import type { StudioRow } from '../../lib/studio/studioApi'
import { ask } from '../Ask'
import { Badge, Button } from '../ui'
import { PageCanvas } from './PageCanvas'
import { stateOf } from './StudioMake'
import './DesignGuide.css'

const NONE: Pictures = {}
const today = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10)
type Shown = keyof typeof SHOW
const pct = (v: number, all: number) => `${v / all * 100}%`

/** 릴스 커버 견본. 사진 자리는 회색 */
function ReelFace({ sample }: { sample: (typeof REEL_SAMPLES)[number] }) {
  const el = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    let live = true
    loadReelArt().then(() => {
      const x = el.current?.getContext('2d')
      if (!live || !x) return
      x.setTransform(1 / 3, 0, 0, 1 / 3, 0, 0)
      const cover = { ...sample, tags: [...sample.tags], lines: [...sample.lines], photo: { clip: '', start: 0 } } as unknown as ReelPlan['cover']
      drawCover(x, { form: 'two', series: sample.style, cover } as unknown as ReelPlan, [null], cover)
    }).catch(() => undefined)
    return () => { live = false }
  }, [sample])
  return <canvas ref={el} width={360} height={640} role="img" aria-label={`${sample.style.toUpperCase()} 커버 견본`} />
}

/** 안 되는 예에 덧그리는 것 (그림 위에만, 실제 그림에는 없음) */
function Wrong({ flaw }: { flaw: Flaw }) {
  const { w, h, end, side } = GRID
  if (flaw === 'check') return <i className="dg-w check" aria-hidden />
  if (flaw === 'blur') return <><i className="dg-w haze top" aria-hidden /><i className="dg-w haze low" aria-hidden /></>
  if (flaw === 'low') return <i className="dg-w text" aria-hidden style={{ left: pct(side, w), top: pct(end + 18, h) }}>더 넣고 싶은 설명을 여기에 적음</i>
  if (flaw === 'stack') return <i className="dg-w paper" aria-hidden style={{ left: pct(112, w), top: pct(1046, h), width: pct(931, w), height: pct(46, h) }} />
  return <i className="dg-w paper" aria-hidden style={{ left: 0, top: pct(end - 300, h), width: '100%', height: pct(300, h) }} />
}

export default function DesignGuide({ reviews }: { reviews: Review[] }) {
  const { api, version } = useApp()
  const { query, navigate } = useRouter()
  const { run, busy } = useAction()
  const all = useAsync(() => api.studioAll(), [api, version], [] as StudioRow[])
  const part = PARTS.find(p => p.key === query.get('part')) ?? PARTS[0]
  const shown = part.key in SHOW ? part.key as Shown : null

  // 가장 최근에 배포한 편을 본보기로. 없으면 빈 견본
  const live = useMemo(() => {
    if (!shown) return null
    const good = all.data.filter(i => i.series === shown && designOf(i.series, i.doc) === 'now' && Object.keys(i.doc.photos).length > 2)
    return good.find(i => ['게시함', '승인'].includes(reviews.find(r => r.id === i.review_id)?.status ?? '')) ?? null
  }, [shown, all.data, reviews])
  const blank = useMemo(() => (shown ? starterDoc(STARTERS.find(s => s.id === shown)!, today()) : null), [shown])
  const doc = live?.doc ?? blank
  const pages = useMemo(() => (!shown || !doc || !blank ? [] : SHOW[shown].map(n => { const kind = blank.pages[n][0]; return doc.pages.findIndex(p => p[0] === kind) }).filter(n => n >= 0)), [shown, doc, blank])
  const [pics, setPics] = useState<{ doc: StudioDoc; pics: Pictures } | null>(null)
  useEffect(() => {
    if (!live) return
    let on = true
    loadPictures(api, live.doc, pages.flatMap(n => slotsOf(live.series, live.doc, n))).then(p => { if (on) setPics({ doc: live.doc, pics: p }) }).catch(() => undefined)
    return () => { on = false }
  }, [api, live, pages])
  const shots = pics && pics.doc === doc ? pics.pics : NONE
  const bad = part.pair && blank && doc ? doc.pages.findIndex(p => p[0] === blank.pages[part.pair!.page][0]) : -1

  // 예전 디자인으로 남은 편
  const list = all.data.map(i => ({ i, d: designOf(i.series, i.doc) })), old = list.filter(x => x.d === 'old')
  const names = [...new Set(list.map(x => x.i.series))]
  const change = async ({ i }: { i: StudioRow }) => {
    const next = restyle(i.series, i.doc)
    if (!next || !await ask(`'${i.title}'을 확정 디자인으로 바꿀까요? 글과 사진은 그대로이고, 앞의 모양은 '지난 버전'에서 되돌릴 수 있습니다. 이미 올린 게시물은 바뀌지 않습니다.`)) return
    await run(() => api.saveStudio({ id: i.id, revision: i.revision, series: i.series, week: i.week, title: i.title.endsWith('새 콘텐츠') ? defaultTitle(i.series, next) : i.title, doc: next }), '확정 디자인으로 바꿨습니다.')
  }

  const advice = <div className="dg-do"><div><h4>이렇게 합니다</h4><ul>{part.ok.map(t => <li key={t}>{t}</li>)}</ul></div><div className="no"><h4>하지 않습니다</h4><ul>{part.no.map(t => <li key={t}>{t}</li>)}</ul></div></div>
  return <section className="dg">
    <p className="dg-note"><b>디자인은 저절로 입혀집니다</b><span>제작실에서 새로 만드는 편은 모두 이 디자인입니다. 글과 사진만 바꾸면 됩니다.</span></p>
    <div className="dg-pick" role="group" aria-label="시리즈">{PARTS.map(p => <button key={p.key} type="button" aria-pressed={p.key === part.key} onClick={() => navigate(p.key === 'common' ? '/review?m=design' : `/review?m=design&part=${p.key}`)}>{p.name}</button>)}</div>
    <p className="dg-line">{part.line}</p>

    {part.key === 'common' && <>
      <div className="dg-two">
        <section><h3>높이와 여백</h3><div className="dg-size">
          <figure className="dg-grid" role="img" aria-label="피드 한 장의 높이와 여백">
            {([['로고', GRID.logo, 60], ['제목', GRID.title, GRID.titleEnd - GRID.title], ['사진의 주인공', 600, 440], ['내용 상자', 1090, GRID.end - 1090]] as const).map(([n, t, h]) => <span key={n} style={{ left: pct(GRID.side, GRID.w), right: pct(GRID.side, GRID.w), top: pct(t, GRID.h), height: pct(h, GRID.h) }}>{n}</span>)}
            <em style={{ top: pct(GRID.end, GRID.h) }}>비워 두는 여백</em>
          </figure>
          <table><thead><tr><th>자리</th><th>값</th></tr></thead><tbody>{SPACE.map(s => <tr key={s.name}><td>{s.name}</td><td><b>{s.value}</b><p>{s.note}</p></td></tr>)}</tbody></table>
        </div></section>
        <section><h3>색</h3><ul className="dg-colors">{COLORS.map(c => <li key={c.value}><i style={{ background: c.value }} aria-hidden /><b>{c.name}</b><code>{c.value}</code><span>{c.use}</span></li>)}</ul>
          <h3>글자</h3><table><thead><tr><th>쓰는 곳</th><th>크기</th><th>글꼴</th></tr></thead><tbody>{TYPE.map(t => <tr key={t.where}><td>{t.where}</td><td>{t.size}</td><td>{t.font}</td></tr>)}</tbody></table></section>
      </div>
    </>}

    {shown && doc && <section><h3>{part.name} 모양{live && <small>최근 편</small>}</h3>
      <ol className={`dg-shots n${pages.length}`}>{pages.map(n => <li key={n}><PageCanvas series={shown} doc={doc} pics={shots} page={n} width={480} label={`${part.name} ${pageName(shown, doc, n)}`} /><span>{pageName(shown, doc, n).replace(/ \d+$/, '')}</span></li>)}</ol>
    </section>}
    {part.key === 'reel' && <section><h3>릴스 커버</h3><ol className="dg-shots n4">{REEL_SAMPLES.map(s => <li key={s.style}><ReelFace sample={s} /><span>{s.style.toUpperCase()}</span></li>)}</ol></section>}

    <div className="dg-two">
      <section><h3>정해진 모양</h3><dl>{part.rules.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
        {shown && advice}{part.key === 'common' && <><h3>쓰는 차례</h3><ol>{USE.map(u => <li key={u}>{u}</li>)}</ol></>}
      </section>
      {!shown && <section><h3>지킬 것</h3>{advice}</section>}
      {shown && part.pair && doc && bad >= 0 && <section><h3>되는 예와 안 되는 예</h3><div className="dg-pair">
        <figure><div><PageCanvas series={shown} doc={doc} pics={shots} page={bad} width={480} label="되는 예" /></div><figcaption><Badge>됨</Badge> {part.pair.ok}</figcaption></figure>
        <figure className="no"><div><PageCanvas series={shown} doc={doc} pics={shots} page={bad} width={480} label="안 되는 예" /><Wrong flaw={part.pair.flaw} /></div><figcaption><Badge>안 됨</Badge> {part.pair.no}</figcaption></figure>
      </div></section>}
    </div>

    <section><h3>제작실 콘텐츠의 디자인</h3>
      {all.error ? <p>{all.error} <Button kind="outline" size="sm" onClick={all.reload}>다시 불러오기</Button></p> : all.loading && !all.data.length ? <p>불러오는 중</p> : <>
        <p className="dg-line">{old.length ? `모두 ${list.length}편 가운데 ${old.length}편이 예전 디자인입니다.` : `모두 ${list.length}편이고 예전 디자인은 없습니다.`}</p>
        <div className="dg-two">
          <table><thead><tr><th>시리즈</th><th>확정 디자인</th><th>직접 그림</th><th>예전 디자인</th></tr></thead><tbody>{names.map(s => { const n = (d: string) => list.filter(x => x.i.series === s && x.d === d).length; return <tr key={s}><td>{seriesOf(s as SeriesKey).name}</td><td>{n('now')}</td><td>{n('hand')}</td><td>{n('old') ? <b>{n('old')}</b> : 0}</td></tr> })}</tbody></table>
          <ul className="dg-old">{old.map(x => { const auto = x.i.series === 'howto' && !x.i.review_id && x.i.week >= weekOf(); return <li key={x.i.id}><Link to={`/review?edit=${x.i.id}`}>{x.i.title}</Link><span>{auto ? '올리는 주 월요일에 새 디자인으로 저절로' : stateOf(x.i, reviews).text}</span>{!auto && (restyle(x.i.series, x.i.doc) ? <Button kind="outline" size="sm" disabled={busy} onClick={() => void change(x)}>새 디자인으로</Button> : <span>새로 만들기</span>)}</li> })}{!old.length && <li><span>바꿀 것이 없습니다.</span></li>}</ul>
        </div></>}
    </section>
  </section>
}
