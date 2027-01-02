// 제작실 › 분석실 (2027-01-02 대표 '우리 인스타그램과 유튜브 틱톡을 분석하는 기능을 만들어 … 1주일 단위로 분석에서 나온 자료들을 다음주에 반영하는 시스템으로')
//  월요일마다 서버(studio-lab)가 저절로 분석해 두고, 사람은 '다음 주 영상에 넣을 것'만 정한다. 반영한 것은 새 릴스 대본에 들어가고 다음 분석이 통했는지 다시 잰다
//  매체마다 조회를 세는 법이 달라 더하지 않는다. 못 잰 값은 '확인 안 됨'
import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, ExternalLink, RefreshCw, Search } from 'lucide-react'
import { ask } from '../Ask'
import { SummaryLines } from '../SummaryLines'
import { Badge, Button, Empty, SectionHead } from '../ui'
import { useAction, useApp, useAsync } from '../../lib/app'
import { isReviewer, type ReviewRoles } from '../../lib/contentReview'
import { relativeLabel, shortDate, toDateKey } from '../../lib/date'
import type { Rule } from '../../lib/studio/labApi'
import { addDay, hotTraits, LAB_NAME, MIN, mondayOf, SOURCES, traitOf, type LabRow, type Ranked, type RuleCheck, type Verdict, type WeekMedia } from '../../../supabase/functions/studio-lab/rules'
import './LabDesk.css'

const num = (v: number | null, unit = '') => (v == null ? '확인 안 됨' : `${v.toLocaleString('ko-KR', { maximumFractionDigits: 1 })}${unit}`)
const signed = (v: number | null) => (v == null ? '확인 안 됨' : `${v > 0 ? '+' : ''}${v.toLocaleString('ko-KR')}`)
const ROWS: { name: string; now: (m: WeekMedia) => string; old?: (m: WeekMedia) => number | null; unit?: string }[] = [
  { name: '팔로워 · 구독자', now: m => num(m.fans) },
  { name: '한 주 동안', now: m => signed(m.gained) },
  { name: '새로 팔로우 / 끊음', now: m => (m.joined == null ? (m.media === 'instagram' ? '확인 안 됨' : '–') : `${num(m.joined)} / ${num(m.left)}`) },
  { name: '분석한 영상', now: m => num(m.posts, '편') },
  { name: '이틀 조회', now: m => num(m.views), old: m => m.before },
  { name: '첫 3초에 넘김', now: m => (m.media === 'instagram' ? num(m.skip, '%') : '–'), old: m => m.skipBefore, unit: '%' },
  { name: '평균 시청', now: m => num(m.stay, '초'), old: m => m.stayBefore, unit: '초' },
  { name: '저장 · 공유 (1,000회마다)', now: m => (m.media === 'instagram' ? num(m.keep) : '–'), old: m => m.keepBefore },
]
const TONE: Record<Verdict, 'green' | 'red' | 'gray' | 'outline'> = { 통함: 'green', '안 통함': 'red', '차이 없음': 'gray', '아직 모름': 'outline' }

export default function LabDesk({ roles }: { roles: ReviewRoles }) {
  const { api, me, version, bump, toast } = useApp()
  const { run, busy } = useAction()
  const [turn, setTurn] = useState(0), [at, setAt] = useState(0), [working, setWorking] = useState(false)
  const weeks = useAsync(() => api.labWeeks(), [api, version, turn], null as LabRow[] | null)
  const rules = useAsync(() => api.labRules(), [api, version, turn], [] as Rule[])
  const may = isReviewer(me, roles), row = weeks.data?.[at] ?? null, asking = row?.research?.state === '조사 중' && Date.now() - Date.parse(row.research.at) < 7 * 60_000 // 서버가 멈췄으면 다시 누를 수 있게 (DB lab_research_take 와 같은 시간)
  // 조사하는 동안 결과가 올 때까지 다시 받아 온다
  useEffect(() => { if (!asking) return; const t = setTimeout(() => setTurn(n => n + 1), 8000); return () => clearTimeout(t) }, [asking, weeks.data, turn])

  const set = async (list: Rule[], to: '제안' | '반영' | '넘김') => {
    const done = to === '반영' ? '다음 릴스 대본부터 이 규칙이 들어갑니다' : to === '넘김' ? '새 대본에 넣지 않습니다' : '기다리는 것으로 되돌렸습니다'
    if (await run(async () => { for (const r of list) await api.improve(r.id, to) }, done)) { bump(); setTurn(n => n + 1) }
  }
  const again = async () => {
    const week = addDay(mondayOf(toDateKey(new Date().toISOString())), -7)
    setWorking(true)
    try { const r = await api.labNow(week); toast(r.proposed ? `다시 계산했습니다. 새 제안이 ${r.proposed}건 있습니다.` : '다시 계산했습니다.'); setTurn(n => n + 1) }
    catch (e) { toast(e instanceof Error ? e.message : '계산하지 못했습니다.') } finally { setWorking(false) }
  }
  const look = async (week: string) => {
    if (!await ask('AI가 웹에서 요즘 통하는 방법을 찾고, 서버가 그 글을 열어 확인한 것만 제안합니다. 이번 달 AI 한도를 조금 씁니다. 시작할까요?')) return
    setWorking(true)
    try { await api.labResearch(week); toast('조사를 시작했습니다. 1~3분 걸리고, 이 화면을 닫아도 계속됩니다.'); setTurn(n => n + 1) }
    catch (e) { toast(e instanceof Error ? e.message : '조사를 시작하지 못했습니다.') } finally { setWorking(false) }
  }

  if (weeks.error && !weeks.data) return <Empty>분석을 불러오지 못했습니다. {weeks.error}</Empty>
  if (!weeks.data) return <Empty>불러오는 중</Empty>
  const wait = rules.data.filter(r => r.status === '제안'), on = rules.data.filter(r => r.status === '반영')
  if (!row) return <div className="lab"><Empty>아직 분석한 주가 없습니다. 매주 월요일 오전 9시 52분에 저절로 분석합니다.</Empty>{may && <div className="lab-btns"><Button kind="primary" disabled={working} onClick={() => void again()}><RefreshCw size={14} /> {working ? '계산하는 중' : '지난주 지금 분석하기'}</Button></div>}</div>
  const w = row.result, hot = hotTraits(row.hot), seen = SOURCES.filter(s => row.sources.find(x => x.key === s.key)?.seen), check = (id: string) => w.checks.find(c => c.id === id)
  return (
    <div className="lab">
      <div className="lab-bar">
        <div className="lab-week">
          <button type="button" aria-label="앞 주 보기" disabled={at + 1 >= weeks.data.length} onClick={() => setAt(at + 1)}><ChevronLeft size={16} /></button>
          <h2>{shortDate(w.from)} ~ {shortDate(w.to)} 분석</h2>
          <button type="button" aria-label="다음 주 보기" disabled={at === 0} onClick={() => setAt(at - 1)}><ChevronRight size={16} /></button>
          <span className="lab-sub">{relativeLabel(row.made_at)} 계산</span>
        </div>
        <div className="lab-btns">
          {at === 0 && <Button kind="outline" size="sm" disabled={working} onClick={() => void again()}><RefreshCw size={13} /> 지금 다시 계산</Button>}
          {may && at === 0 && <Button kind="outline" size="sm" disabled={working || asking} onClick={() => void look(row.week)}><Search size={13} /> {asking ? '조사하는 중' : '최신 트렌드 조사'}</Button>}
        </div>
      </div>

      <div className="lab-two">
        <div className="lab-col">
        <section className="card lab-card lab-o1">
          <SectionHead title="다음 주 영상에 넣을 것" count={wait.length || undefined} right={may && wait.length > 1 ? <Button kind="primary" size="sm" disabled={busy} onClick={() => void set(wait, '반영')}>{wait.length}가지 모두 반영</Button> : undefined} />
          {wait.length ? <ul className="lab-list">{wait.map(r => <li key={r.id}>
            <b>{r.title}</b><p>{r.why}</p>
            <div className="lab-btns">{may && <><Button kind={wait.length > 1 ? 'outline' : 'primary'} size="sm" disabled={busy} onClick={() => void set([r], '반영')}>반영</Button><Button kind="outline" size="sm" disabled={busy} onClick={() => void set([r], '넘김')}>넘기기</Button></>}{r.url && <a className="btn btn-outline btn-sm" href={r.url} target="_blank" rel="noreferrer"><ExternalLink size={13} aria-hidden="true" /> {r.lab ? '잘된 영상' : '근거 글'}</a>}</div>
          </li>)}</ul> : <p className="lab-sub">{on.length ? '지금 정할 것이 없습니다. 반영한 규칙의 결과를 기다립니다.' : w.findings.length ? '찾은 차이대로 이미 만들고 있어 새로 시험할 것이 없습니다.' : '이번 주에는 믿을 만한 차이를 찾지 못했습니다. 영상이 더 쌓이면 다시 봅니다.'}</p>}
          {row.research?.state === '실패' && <p className="lab-sub" role="status">조사: {row.research.note}</p>}
          {row.research?.state === '끝' && row.research.note && <p className="lab-sub" role="status">조사: {row.research.note}</p>}
          <h3>시험하는 규칙</h3>
          {on.length ? <ul className="lab-list">{on.map(r => <li key={r.id}><div className="lab-line"><b>{r.title}</b><Badge tone={TONE[check(r.id)?.verdict ?? '아직 모름']}>{r.lab ? check(r.id)?.verdict ?? '아직 모름' : '사람이 확인'}</Badge></div><p>{r.lab ? checkText(check(r.id)) : '숫자로 저절로 견주지 못하는 규칙입니다. 영상을 보고 정해 주세요.'}</p>{may && <button type="button" className="lab-text" disabled={busy} onClick={() => void set([r], '넘김')}>그만두기</button>}</li>)}</ul> : <p className="lab-sub">반영한 것이 없습니다.</p>}
        </section>
        <section className="card lab-card lab-o2">
          <SectionHead title="한 주 결과" />
          <SummaryLines text={w.say.join('\n')} />
        </section>
        <Posts title="잘된 영상" list={w.top} order="lab-o4" />
        <Posts title="안된 영상" list={w.low} order="lab-o5" />
        </div>
        <div className="lab-col">
        <section className="card lab-card lab-o3">
          <SectionHead title="매체별 숫자" />
          <table className="lab-table">
            <thead><tr><th>숫자</th>{w.media.map(m => <th key={m.media}>{LAB_NAME[m.media]}</th>)}</tr></thead>
            <tbody>{ROWS.map(r => <tr key={r.name}><td>{r.name}</td>{w.media.map(m => { const old = r.old?.(m), v = r.now(m); return <td key={m.media} className={v === '확인 안 됨' || v === '–' ? 'none' : undefined}>{v}{old != null && v !== '–' && <span className="lab-sub">앞 주 {num(old, r.unit)}</span>}</td> })}</tr>)}</tbody>
          </table>
          <p className="lab-sub">조회는 올린 지 이틀째의 가운데 값입니다. 광고로 나간 노출이 섞일 수 있습니다.</p>
        </section>
        <section className="card lab-card lab-o6">
          <SectionHead title="요즘 잘되는 팝업 쇼츠" right={<span className="lab-sub">유튜브, 최근 7일</span>} />
          {hot.length > 0 && <p>많이 보이는 모양: {hot.map(h => `${h.name} ${h.n}편`).join(', ')}</p>}
          {row.hot.length ? <ul className="lab-posts">{row.hot.map(h => <li key={h.id}><a href={`https://www.youtube.com/shorts/${h.id}`} target="_blank" rel="noreferrer">{h.title}</a><span className="lab-n">{num(h.views)}</span><span className="lab-sub">{h.channel} · {h.sec}초 · {shortDate(toDateKey(h.at))}</span></li>)}</ul> : <p className="lab-sub">이 주에 모은 것이 없습니다.</p>}
        </section>
        <section className="card lab-card lab-o7">
          <SectionHead title="플랫폼이 직접 밝힌 것" />
          {seen.length ? <ul className="lab-list">{seen.map(s => <li key={s.key}><b>{s.say}</b><p>“{s.quote}”</p><a className="lab-text" href={s.url} target="_blank" rel="noreferrer">{s.from}</a> <span className="lab-sub">{shortDate(row.sources.find(x => x.key === s.key)!.seen!)} 확인</span></li>)}</ul> : <p className="lab-sub">확인된 글이 없습니다.</p>}
          {row.news.length > 0 && <><h3>새 소식</h3><ul className="lab-posts">{row.news.map(n => <li key={n.url}><a href={n.url} target="_blank" rel="noreferrer">{n.title}</a><span className="lab-n" /><span className="lab-sub">{n.from} · {shortDate(n.day)}</span></li>)}</ul></>}
        </section>
        </div>
      </div>
    </div>
  )
}

function checkText(c: RuleCheck | undefined): string {
  if (!c) return '다음 월요일 분석부터 결과가 나옵니다.'
  if (!c.made) return '마지막 분석까지 반영한 뒤에 올린 영상이 없습니다.'
  const head = `${LAB_NAME[c.media]}에 올린 ${c.made}편 가운데 ${c.kept}편이 이 규칙대로입니다.`
  if (c.now.n && c.base.n) return `${head} 규칙대로 ${c.now.n}편은 그 주 평소의 ${num(c.now.value)}배, 아닌 ${c.base.n}편은 ${num(c.base.value)}배입니다.${c.verdict === '아직 모름' ? ` 규칙대로 ${MIN.kept}편과 아닌 것 ${MIN.other}편이 모이면 정합니다.` : ''}`
  return c.kept === c.made ? `${head} 견줄 영상이 없습니다. 몇 편은 예전 방식으로 올려야 결과가 나옵니다.` : `${head} 올린 지 이틀이 지나면 견줍니다.`
}

function Posts({ title, list, order }: { title: string; list: Ranked[]; order: string }) {
  return (
    <section className={`card lab-card ${order}`}>
      <SectionHead title={title} />
      {list.length ? [...new Set(list.map(p => p.media))].map(k => <div key={k}><h3>{LAB_NAME[k]}</h3><ul className="lab-posts">{list.filter(p => p.media === k).map(p => <li key={p.ref}>
        <a href={p.url} target="_blank" rel="noreferrer">{p.title}</a><span className="lab-n">{num(p.views)}</span>
        <span className="lab-sub">{[p.times != null && `평소의 ${num(p.times)}배`, p.keep != null && `저장 · 공유 ${num(p.keep)}`, p.skip != null && `첫 3초 넘김 ${num(p.skip)}%`, p.subs ? `구독 ${num(p.subs)}` : '', ...p.traits.map(t => traitOf(t)?.tag)].filter(Boolean).join(' · ')}</span>
      </li>)}</ul></div>) : <p className="lab-sub">이 주에 견줄 영상이 없습니다.</p>}
    </section>
  )
}
