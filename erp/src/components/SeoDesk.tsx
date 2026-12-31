// 검색 개선 (2026-12-31 대표 '색인과 seo,geo,aeo, 개선 작업하는 개발을 인트라넷 제작실에 넣고')
//  고칠 것 → 읽어 보고 적용 → 검색 사이트에 다시 알림 → 적용한 것에서 앞뒤 숫자. 점검과 고칠 안은 서버(seo-desk)가 매일 아침 만든다
//  적용은 검수자가 누를 때만. 저절로 적용하는 길을 만들지 말 것
import { useEffect, useRef, useState } from 'react'
import { Check, ExternalLink, RefreshCw, Undo2 } from 'lucide-react'
import { friendlyError } from '../lib/api'
import { useApp, useAsync } from '../lib/app'
import { dateTimeLabel, shortDate, toDateKey } from '../lib/date'
import { KIND } from '../lib/searchIndex'
import { AREA_SAY, areasOf, effect, FIELD_SAY, reach, readyOnes, shownFields, type Field, type SeoBoard, type SeoDone, type SeoFix, type Words } from '../lib/seoDesk'
import { DESC_MAX, GEO_MAX, wordsProblem } from '../../supabase/functions/seo-desk/rules'
import { Button, Empty, Modal } from './ui'
import './SeoDesk.css'

const num = (n: number) => n.toLocaleString('ko-KR'), FIRST = 12
const LIMIT: Partial<Record<Field, number>> = { title: 60, description: DESC_MAX, geo_summary: GEO_MAX }

/** 칸이 넓으면 목록 옆에, 좁으면 고른 글 바로 아래에 편다 */
function useWide(at: number) {
  const ref = useRef<HTMLElement>(null), [wide, setWide] = useState(true)
  useEffect(() => {
    if (!ref.current) return
    const o = new ResizeObserver(([e]) => setWide(e.contentRect.width >= at))
    o.observe(ref.current)
    return () => o.disconnect()
  }, [at])
  return [ref, wide] as const
}

export function SeoDesk() {
  const { api, version, toast } = useApp()
  const { data, loading, error, reload } = useAsync(() => api.seoBoard(), [api, version], null as SeoBoard | null)
  const [ref, wide] = useWide(860), [tab, setTab] = useState<'open' | 'done'>('open'), [picked, setPicked] = useState<string | null>(null), [more, setMore] = useState(FIRST), [busy, setBusy] = useState(''), [ask, setAsk] = useState(false)
  const run = async (key: string, work: () => Promise<string>) => { setBusy(key); try { toast(await work()) } catch (e) { toast(friendlyError(e)) } finally { setBusy(''); reload() } }
  const open = data?.open ?? [], ready = readyOnes(open), may = !!data?.may
  // 좁은 화면은 눌러야 펴진다. 넓은 화면은 첫 글을 펴 둔다
  const now = open.find(f => f.id === picked) ?? (wide ? open[0] : undefined)
  const all = async () => {
    setAsk(false)
    let ok = 0; const bad: string[] = []
    for (const f of ready) { setBusy(`all ${ok + bad.length + 1}`); try { await api.applySeoFix(f.id, f.after); ok++ } catch (e) { bad.push(`${f.title}: ${friendlyError(e)}`) } }
    setBusy(''); reload()
    toast(bad.length ? `${num(ok)}건 적용, ${num(bad.length)}건은 못 했습니다. ${bad[0]}` : `${num(ok)}건을 홈페이지에 반영했습니다.`)
  }
  const edit = now && <Editor key={now.id} fix={now} may={may} busy={busy !== ''} onApply={w => void run(now.id, async () => { await api.applySeoFix(now.id, w); return '홈페이지에 반영했습니다. 다음 매시간 알림 때 네이버와 빙에 다시 알립니다.' })}
    onKeep={() => void run(now.id, async () => { await api.keepSeoFix(now.id); return '그대로 두기로 했습니다. 같은 안은 다시 권하지 않습니다.' })} />
  return (
    <section className="sd" aria-label="검색 개선" ref={ref}>
      <header><h2>검색 개선</h2><span className="sd-sub">{data?.info ? `매일 아침 자동 점검 · ${dateTimeLabel(data.info.ran_at)} · 글 ${num(data.info.scanned)}건 확인` : '매일 아침 6시 10분에 자동 점검'}</span>
        {may && <Button kind="outline" size="sm" disabled={busy !== ''} onClick={() => void run('scan', async () => { const r = await api.seoScan(); return `글 ${num(r.scanned)}건을 점검했습니다. 고칠 것 ${num(r.open)}건.` })}><RefreshCw size={13} /> {busy === 'scan' ? '점검 중' : '지금 다시 점검'}</Button>}</header>
      <p className="sd-how">고칠 안을 읽고 ‘적용’을 누르면 홈페이지의 검색 문구가 바뀌고, 네이버와 빙에 저절로 다시 알립니다. 글 본문은 바뀌지 않습니다.</p>
      {error && !loading ? <p role="alert">불러오지 못했습니다. <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p> : !data ? <Empty>불러오는 중</Empty> : <>
        <div className="sd-bar">
          <div className="sd-pick" role="group" aria-label="보기">{([['open', '고칠 것', open.length], ['done', '적용한 것', data.done.length]] as const).map(([k, t, c]) => <button key={k} type="button" aria-pressed={tab === k} onClick={() => setTab(k)}>{t} {num(c)}</button>)}</div>
          {tab === 'open' && may && ready.length > 1 && <Button kind="blue" size="sm" disabled={busy !== ''} onClick={() => setAsk(true)}><Check size={13} /> {busy.startsWith('all') ? `${busy.slice(4)} / ${ready.length} 적용 중` : `바로 쓸 수 있는 ${num(ready.length)}건 모두 적용`}</Button>}
        </div>
        {tab === 'done' ? <Done rows={data.done} may={may} busy={busy} onUndo={d => void run(d.id, async () => { await api.undoSeoFix(d.id); return '적용 전 문구로 되돌렸습니다.' })} />
          : !open.length ? <Empty>{data.info ? '고칠 것이 없습니다. 내일 아침 새 글까지 다시 점검합니다.' : '아직 점검하지 않았습니다. ‘지금 다시 점검’을 누르거나 내일 아침을 기다려 주세요.'}</Empty>
          : <div className={wide ? 'sd-two' : ''}>
            <div><ul className="sd-list">{open.slice(0, more).map(f => <li key={f.id}>
              <button type="button" className="sd-row" aria-expanded={now?.id === f.id} onClick={() => setPicked(!wide && now?.id === f.id ? null : f.id)}>
                <span className="sd-name">{f.title}</span>
                <span className="sd-tags"><span>{KIND[f.kind]}</span>{areasOf(f).map(a => <span key={a}>{a} {AREA_SAY[a]}</span>)}{f.need.length > 0 && <b>직접 적을 칸 있음</b>}</span>
              </button>
              {!wide && now?.id === f.id && edit}
            </li>)}</ul>
              {open.length > more && <Button kind="ghost" size="sm" onClick={() => setMore(more + 20)}>{num(open.length - more)}건 더 보기</Button>}</div>
            {wide && edit}
          </div>}
      </>}
      {ask && <Modal title={`${num(ready.length)}건을 모두 적용할까요?`} onClose={() => setAsk(false)} actions={<><Button kind="outline" onClick={() => setAsk(false)}>더 볼게요</Button><Button onClick={() => void all()}>모두 적용</Button></>}>
        <p>홈페이지의 검색 제목 · 설명 · 질문과 답 · AI 요약이 바로 바뀝니다. 글마다 ‘적용한 것’에서 되돌릴 수 있습니다.</p>
        <ul className="sd-ask">{ready.map(f => <li key={f.id}>{f.after.title}</li>)}</ul></Modal>}
    </section>
  )
}

function Editor({ fix, may, busy, onApply, onKeep }: { fix: SeoFix; may: boolean; busy: boolean; onApply: (w: Words) => void; onKeep: () => void }) {
  const [w, setW] = useState<Words>(fix.after), bad = wordsProblem(w)
  const text = (k: 'title' | 'description' | 'geo_summary') => <>
    <p className="sd-was"><span>지금</span>{fix.before?.[k] || '없음'}</p>
    <textarea aria-label={FIELD_SAY[k][0]} rows={k === 'title' ? 1 : k === 'description' ? 3 : 4} readOnly={!may} value={w[k]} placeholder={fix.need.includes(k) ? '글에서 가져올 문장이 없습니다. 직접 적어 주세요.' : ''} onChange={e => setW({ ...w, [k]: e.target.value.replace(/\n/g, ' ') })} />
    <span className={`sd-count${w[k].length > LIMIT[k]! ? ' bad' : ''}`}>{w[k].length} / {LIMIT[k]}자</span></>
  return (
    <div className="sd-edit">
      <a className="sd-link" href={fix.url} target="_blank" rel="noreferrer">글 보기 <ExternalLink size={13} /></a>
      <ul className="sd-why">{fix.issues.map(i => <li key={i.say}><b>{i.area}</b><span>{i.say}</span></li>)}</ul>
      {shownFields(fix).map(k => <div key={k} className="sd-field">
        <h4>{FIELD_SAY[k][0]} <span className="sd-sub">{FIELD_SAY[k][1]}</span></h4>
        {k === 'faq' ? w.faq.map((x, i) => <label key={x.q} className="sd-qa"><span>{x.q}</span><textarea rows={2} readOnly={!may} value={x.a} onChange={e => setW({ ...w, faq: w.faq.map((y, j) => (j === i ? { ...y, a: e.target.value.replace(/\n/g, ' ') } : y)) })} /></label>)
          : k === 'keywords' ? <p className="sd-was"><span>뺄 것</span>{(fix.before?.keywords ?? []).filter(x => !w.keywords.includes(x)).join(', ')}</p> : text(k)}
      </div>)}
      {may ? <div className="sd-do"><Button disabled={busy || !!bad} onClick={() => onApply(w)}><Check size={14} /> 적용</Button><Button kind="outline" disabled={busy} onClick={onKeep}>그대로 두기</Button>{bad && <span className="sd-sub">{bad}</span>}</div>
        : <p className="sd-sub">적용은 검수자만 할 수 있습니다.</p>}
    </div>
  )
}

function Done({ rows, may, busy, onUndo }: { rows: SeoDone[]; may: boolean; busy: string; onUndo: (d: SeoDone) => void }) {
  if (!rows.length) return <Empty>아직 적용한 것이 없습니다.</Empty>
  return <>
    <p className="sd-sub">노출과 클릭은 적용 앞 7일과 뒤 14일의 하루 평균입니다. 구글 숫자는 사흘쯤 늦게 오고, 하루에 많이 보인 50쪽만 들어와 나머지는 ‘확인 안 됨’입니다.</p>
    <div className="sd-table" role="table" aria-label="적용한 것">
      <div className="sd-tr sd-th" role="row">{['글', '구글 노출', '구글 클릭', '구글', '네이버', '빙', ''].map((t, i) => <span key={i} role="columnheader">{t}</span>)}</div>
      {rows.map(d => { const r = reach(d), off = d.status === '되돌림'
        return <div className="sd-tr" role="row" key={d.id}>
          <span role="cell" className="sd-name"><a href={d.url} target="_blank" rel="noreferrer">{off ? d.title : d.after.title}</a><span className="sd-sub">{off ? '되돌림' : '적용'} {d.decided_at && shortDate(toDateKey(d.decided_at))}{d.who && ` · ${d.who}`}</span></span>
          {([['구글 노출', effect(d, 'impressions')], ['구글 클릭', effect(d, 'clicks')], ['구글', r.google], ['네이버', r.naver], ['빙', r.bing]] as const).map(([k, v]) => <span role="cell" key={k}><span className="sd-m">{k}</span>{v}</span>)}
          <span role="cell">{may && !off && <Button kind="ghost" size="sm" disabled={busy !== ''} onClick={() => onUndo(d)}><Undo2 size={13} /> 되돌리기</Button>}</span>
        </div> })}
    </div></>
}
