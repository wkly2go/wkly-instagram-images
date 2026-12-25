// 제작실 › 광고 › A/B 테스트: 두 안을 정해 두면 이미 모으는 숫자로 저절로 견주고, 결과는 사람이 정함 (2026-12-25)
//  광고를 켜거나 예산을 바꾸지 않음. 배운 것은 다음 광고 기획 · 문구 요청에 함께 들어가고, 게시물은 '개선할 것'에도 올릴 수 있음
import { useMemo, useState } from 'react'
import { Plus, X } from 'lucide-react'
import type { AdPlan } from '../../lib/adPlan'
import { AB_METRICS, AB_REFS_MAX, abProblem, abResult, abValue, abVerdict, adRef, adRefName, type AbDraft, type AbKind, type AbMetric, type AbScore, type AbSide, type AbTest, type AbWinner } from '../../lib/abTest'
import { useAction, useApp, useAsync } from '../../lib/app'
import type { PostPerf } from '../../lib/contentPerf'
import { MEDIA_NAME, type PostMedia } from '../../lib/contentReview'
import { addDays, shortDate, toDateKey, todayKey } from '../../lib/date'
import type { AdDaily } from '../../lib/types'
import { ask } from '../Ask'
import { Button, Empty, Field, Modal } from '../ui'
import './AbTests.css'

const MEDIA: PostMedia[] = ['instagram', 'youtube', 'tiktok', 'homepage']
const fresh = (over: Partial<AbDraft> = {}): AbDraft => ({ title: '', what: '', kind: '게시물', metric: '조회', a: { label: '', refs: [] }, b: { label: '', refs: [] }, start_on: todayKey(), end_on: addDays(todayKey(), 13), ...over })

export function AbTests() {
  const { api, version } = useApp()
  const { run, busy } = useAction()
  const [draft, setDraft] = useState<AbDraft | null>(null)
  const [close, setClose] = useState<AbTest | null>(null)
  const tests = useAsync(() => api.abTests(), [api, version], [] as AbTest[])
  const perf = useAsync(() => api.postPerformance(90), [api, version], [] as PostPerf[])
  const ads = useAsync(() => api.listAdDaily(addDays(todayKey(), -90), todayKey()), [api, version], [] as AdDaily[])
  const plans = useAsync(() => api.adPlans(), [api, version], [] as AdPlan[]).data
  const live = tests.data.filter(t => t.status === '진행'), done = tests.data.filter(t => t.status === '끝')
  const planned = tests.loading || tests.error ? [] : plans.filter(p => p.status === '승인' && p.end_on >= todayKey()).flatMap(p => p.tests).filter(t => !tests.data.some(x => x.title === t.name))
  const failed = tests.error || perf.error || ads.error
  const drop = async (t: AbTest) => { if (await ask(`'${t.title}' 시험을 그만둘까요? 목록에서 빠지고, 게시물과 광고는 그대로입니다.`)) void run(() => api.abTestDrop(t.id), '시험을 그만뒀습니다.') }
  return (
    <div className="ab">
      <header className="ab-head"><p className="rv-sub">두 안을 정해 두면 모이는 숫자로 저절로 견줍니다. 광고비는 바뀌지 않습니다.</p><Button className="primary" size="sm" onClick={() => setDraft(fresh())}><Plus size={13} /> 시험 만들기</Button></header>
      {failed && <p role="alert">{failed} <Button kind="outline" size="sm" onClick={() => { tests.reload(); perf.reload(); ads.reload() }}>다시 불러오기</Button></p>}
      {live.length > 0 ? <section aria-label="진행 중인 시험"><h2>진행 중 {live.length}건</h2><div className="ab-list">{live.map(t => <LiveTest key={t.id} test={t} perf={perf.data} ads={ads.data} ready={!perf.loading && !ads.loading && !perf.error && !ads.error} busy={busy} onClose={() => setClose(t)} onDrop={() => void drop(t)} />)}</div></section>
        : !planned.length && !done.length && !failed && <Empty>{tests.loading ? '불러오는 중' : '진행 중인 시험이 없습니다.'}</Empty>}
      {planned.length > 0 && <section aria-label="집행안에 있는 시험"><h2>집행안에 있는 시험</h2><ul className="ab-rows">{planned.map(t => (
        <li key={t.name}><div><b>{t.name}</b><p>{t.what}</p><p className="rv-sub">판단: {t.judge}</p></div><Button kind="outline" size="sm" onClick={() => setDraft(fresh({ title: t.name, what: t.what, kind: '광고', metric: '클릭률', end_on: addDays(todayKey(), Math.max(1, t.days) - 1) }))}>시작</Button></li>
      ))}</ul></section>}
      {done.length > 0 && <section aria-label="끝난 시험"><h2>배운 것</h2><ul className="ab-rows">{done.map(t => (
        <li key={t.id}><div><b>{t.learned || t.title}</b><p className="rv-sub"><span>{t.title}</span>{' · '}<span>{t.winner === '차이 없음' ? '차이 없음' : `${t.winner}안 ${(t.winner === 'A' ? t.a : t.b).label}`}</span>{t.decided_at && <>{' · '}<span>{shortDate(toDateKey(t.decided_at))} {t.decider?.name}</span></>}</p></div></li>
      ))}</ul></section>}
      {draft && <TestForm first={draft} perf={perf.data} ads={ads.data} onClose={() => setDraft(null)} />}
      {close && <Decide test={close} suggest={abVerdict(abResult(close, perf.data, ads.data)).winner} onClose={() => setClose(null)} />}
    </div>
  )
}

function LiveTest({ test: t, perf, ads, ready, busy, onClose, onDrop }: { test: AbTest; perf: PostPerf[]; ads: AdDaily[]; ready: boolean; busy: boolean; onClose: () => void; onDrop: () => void }) {
  const r = useMemo(() => abResult(t, perf, ads), [t, perf, ads]), v = abVerdict(r), over = t.end_on < todayKey()
  const line = (k: 'A' | 'B', side: AbSide, s: AbScore) => (
    <tr className={v.winner === k ? 'win' : undefined}><th scope="row">{k}안</th><td>{side.label}</td><td className="n">{ready ? abValue(t.metric, s.value) : '–'}</td><td className="n">{ready ? s.count.toLocaleString('ko-KR') : '–'}</td></tr>
  )
  return (
    <article className="ab-card" aria-label={t.title}>
      <header><h3>{t.title}</h3><span className="rv-sub">{shortDate(t.start_on)} – {shortDate(t.end_on)}</span></header>
      {t.what && <p>{t.what}</p>}
      <table><thead><tr><th scope="col">안</th><th scope="col">내용</th><th scope="col" className="n">{t.metric}</th><th scope="col" className="n">{t.kind === '광고' ? '클릭' : '편수'}</th></tr></thead><tbody>{line('A', t.a, r.a)}{line('B', t.b, r.b)}</tbody></table>
      {ready && <p><b>{v.text}</b> <span className="rv-sub">{r.note}</span></p>}
      <footer>{over && <span>기간이 끝났습니다.</span>}<Button className={over || v.winner ? 'primary' : ''} kind="outline" size="sm" disabled={busy} onClick={onClose}>결과 정하기</Button><Button kind="outline" size="sm" disabled={busy} onClick={onDrop}>그만두기</Button></footer>
    </article>
  )
}

function Decide({ test: t, suggest, onClose }: { test: AbTest; suggest: AbWinner | null; onClose: () => void }) {
  const { api } = useApp()
  const { run, busy } = useAction()
  const [winner, setWinner] = useState<AbWinner | null>(suggest)
  const [learned, setLearned] = useState('')
  const [rule, setRule] = useState(false)
  const picks: [AbWinner, string][] = [['A', `A안 ${t.a.label}`], ['B', `B안 ${t.b.label}`], ['차이 없음', '차이 없음']]
  return (
    <Modal title={`${t.title} 결과`} onClose={onClose} actions={<><Button kind="outline" onClick={onClose}>닫기</Button><Button className="primary" disabled={busy || !winner} onClick={async () => { if (await run(() => api.abTestDecide(t.id, winner!, learned, rule), '결과를 남겼습니다.')) onClose() }}>결과 남기기</Button></>}>
      <div className="ab-form">
        {!suggest && <p>아직 자료가 모자랍니다. 지금 정하면 참고로만 봐 주세요.</p>}
        <div className="ab-picks" role="radiogroup" aria-label="더 나은 안">{picks.map(([k, label]) => <label key={k}><input type="radio" name="ab-winner" checked={winner === k} onChange={() => setWinner(k)} /> {label}</label>)}</div>
        <Field label="배운 것 한 줄 (다음 광고 기획과 문구에 함께 들어갑니다)"><textarea className="input" rows={2} maxLength={200} value={learned} onChange={e => setLearned(e.target.value)} placeholder="예: 제목은 장소 이름으로 시작한다" /></Field>
        {t.kind === '게시물' && <label className="ab-check"><input type="checkbox" checked={rule} disabled={!learned.trim()} onChange={e => setRule(e.target.checked)} /> 대시보드 '개선할 것'에도 올리기</label>}
      </div>
    </Modal>
  )
}

function TestForm({ first, perf, ads, onClose }: { first: AbDraft; perf: PostPerf[]; ads: AdDaily[]; onClose: () => void }) {
  const { api, toast } = useApp()
  const { run, busy } = useAction()
  const [d, setD] = useState(first)
  const [media, setMedia] = useState<PostMedia>('instagram')
  const set = (x: Partial<AbDraft>) => setD(v => ({ ...v, ...x }))
  const none = (kind: AbKind, metric: AbMetric) => set({ kind, metric, a: { ...d.a, refs: [] }, b: { ...d.b, refs: [] } })
  const options = useMemo<[string, string][]>(() => d.kind === '광고'
    ? [...new Set(ads.map(adRef))].map(r => [r, `${r.slice(0, r.indexOf('|'))} · ${adRefName(r)}`])
    : perf.filter(p => p.media === media && p.published_at).sort((x, y) => y.published_at!.localeCompare(x.published_at!)).map(p => [p.ref, `${shortDate(toDateKey(p.published_at!))} ${p.title}`]), [d.kind, ads, perf, media])
  const nameOf = (ref: string) => options.find(o => o[0] === ref)?.[1] ?? ref
  const save = async () => {
    const problem = abProblem(d)
    if (problem) { toast(problem); return }
    if (await run(() => api.abTestStart(d), '시험을 시작했습니다.')) onClose()
  }
  const side = (k: 'a' | 'b') => {
    const s = d[k], name = k === 'a' ? 'A안' : 'B안', left = options.filter(([r]) => !d.a.refs.includes(r) && !d.b.refs.includes(r))
    return (
      <fieldset key={k}><legend>{name}</legend>
        <Field label="무엇이 다른가요?"><input className="input" value={s.label} maxLength={60} onChange={e => set({ [k]: { ...s, label: e.target.value } })} placeholder={k === 'a' ? '예: 공간 사진' : '예: 조건 카드'} /></Field>
        <Field label={d.kind === '광고' ? '캠페인' : '게시물'}><select className="input" value="" disabled={s.refs.length >= AB_REFS_MAX || !left.length} onChange={e => { if (e.target.value) set({ [k]: { ...s, refs: [...s.refs, e.target.value] } }) }}><option value="">{left.length ? '고르기' : '고를 것이 없습니다'}</option>{left.map(([r, label]) => <option key={r} value={r}>{label}</option>)}</select></Field>
        {s.refs.length > 0 && <ul>{s.refs.map(r => <li key={r}><span>{nameOf(r)}</span><button type="button" className="icon-btn" aria-label={`${nameOf(r)} 빼기`} onClick={() => set({ [k]: { ...s, refs: s.refs.filter(x => x !== r) } })}><X size={14} /></button></li>)}</ul>}
      </fieldset>
    )
  }
  return (
    <Modal title="A/B 테스트 만들기" wide onClose={onClose} actions={<><Button kind="outline" onClick={onClose}>닫기</Button><Button className="primary" disabled={busy} onClick={() => void save()}>시작</Button></>}>
      <div className="ab-form">
        <Field label="시험 이름"><input className="input" value={d.title} maxLength={100} onChange={e => set({ title: e.target.value })} placeholder="예: 인터뷰 제목" /></Field>
        <Field label="무엇을 견주나요? (선택)"><textarea className="input" rows={2} value={d.what} maxLength={500} onChange={e => set({ what: e.target.value })} /></Field>
        <div className="ab-grid">
          <Field label="대상"><select className="input" value={d.kind} onChange={e => { const k = e.target.value as AbKind; none(k, AB_METRICS[k][0]) }}><option>게시물</option><option>광고</option></select></Field>
          {d.kind === '게시물' && <Field label="매체"><select className="input" value={media} onChange={e => { setMedia(e.target.value as PostMedia); none('게시물', d.metric) }}>{MEDIA.map(m => <option key={m} value={m}>{MEDIA_NAME[m]}</option>)}</select></Field>}
          <Field label="견줄 숫자"><select className="input" value={d.metric} onChange={e => set({ metric: e.target.value as AbMetric })}>{AB_METRICS[d.kind].map(m => <option key={m}>{m}</option>)}</select></Field>
          <Field label="시작"><input className="input" type="date" value={d.start_on} onChange={e => set({ start_on: e.target.value })} /></Field>
          <Field label="끝"><input className="input" type="date" value={d.end_on} min={d.start_on} onChange={e => set({ end_on: e.target.value })} /></Field>
        </div>
        <div className="ab-sides">{side('a')}{side('b')}</div>
      </div>
    </Modal>
  )
}
