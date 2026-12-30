// 제작 › 만들 목록: 지금 기획 중 · 만드는 중인 콘텐츠를 모두 한곳에 (2026-12-25 대표 '지금 기획중인 우리 컨텐츠를 모두 리스트업해')
import { useMemo, useState } from 'react'
import { Plus } from 'lucide-react'
import { useAction, useApp, useAsync } from '../../lib/app'
import { cleanPlan, emptyPlan, makeGroups, makeRows, PLAN_KINDS, PLAN_STATES, planProblem, type ContentPlan, type MakeRow, type PlanDraft, type PlanKind, type PlanState, type StudioDraft } from '../../lib/contentPlans'
import type { Review } from '../../lib/contentReview'
import { mdWithDay } from '../../lib/interviews'
import { Link, useRouter } from '../../lib/router'
import { makePath, MAKE_NAMES, type MakeKind } from '../../lib/studio/makeTabs'
import type { PopupHead } from '../../lib/studio/popupApi'
import type { TrendHead } from '../../lib/studio/trendApi'
import type { SalesInterview } from '../../lib/types'
import { useWide } from '../../lib/useWide'
import type { VideoEditJob } from '../../lib/videoEdits'
import { Badge, Button, Empty, Field, SectionHead } from '../ui'
import { RecentResults } from './RecentResults'
import './MakeList.css'

const HELP: Partial<Record<MakeKind, string>> = {
  video: '촬영 영상으로 만들고 인스타그램, 유튜브, 틱톡에 올립니다.', carousel: '인스타그램에 올릴 여러 장짜리 게시물입니다.',
  trend: '원고 하나로 홈페이지 글과 캐러셀을 함께 만듭니다.', popup: '팝업을 조사한 내용으로 홈페이지 팝업 스케줄 글을 만듭니다.', item: '현장 사진을 보정해 홈페이지 팝업 아이템 여러 건을 한 번에 만듭니다.', interview: '받은 답변으로 홈페이지 기사와 캐러셀을 만듭니다.', letter: '한 주 소식을 모아 메일로 보낼 레터를 만듭니다.', backlink: '외부 매체 여덟 곳에 실을 글을 씁니다.', creative: '광고에 쓸 이미지를 모으고 검수합니다.',
}

export function MakeList({ reviews }: { reviews: Review[] }) {
  const { api, version } = useApp()
  const { navigate } = useRouter()
  const { ref, wide } = useWide<HTMLDivElement>(900)
  // 좁으면 종류를 제목 아래로 내려 세 칸만
  const { ref: listRef, wide: roomy } = useWide<HTMLElement>(500), cols = roomy ? 4 : 3
  const plans = useAsync(() => api.contentPlans(), [api, version], [] as ContentPlan[])
  const works = useAsync(() => Promise.all([api.videoJobs(), api.listInterviews(), api.studioDrafts(), api.listTrends(), api.listPopups()]), [api, version], [[], [], [], [], []] as [VideoEditJob[], SalesInterview[], StudioDraft[], TrendHead[], PopupHead[]])
  const [kind, setKind] = useState<PlanKind | ''>('')
  const [edit, setEdit] = useState<{ id: string | null; draft: PlanDraft } | null>(null)
  const all = useMemo(() => makeRows({ plans: plans.data, videos: works.data[0], interviews: works.data[1], drafts: works.data[2], trends: works.data[3], popups: works.data[4], reviews }), [plans.data, works.data, reviews])
  const groups = makeGroups(kind ? all.filter(r => r.kind === kind) : all)
  const used = PLAN_KINDS.filter(k => all.some(r => r.kind === k))
  const loading = plans.loading || works.loading, failed = (!plans.loading && plans.error) || (!works.loading && works.error)
  const close = () => setEdit(null)
  const start = <section className="card ml-start">
    <SectionHead title="바로 만들기" />
    <ul>{(['video', 'carousel', 'trend', 'popup', 'item', 'interview', 'letter', 'backlink', 'creative'] as const).map(key => ({ key, label: MAKE_NAMES[key] })).map(t => <li key={t.key}><button type="button" onClick={() => navigate(makePath(t.key))}><b>{t.label}</b><span>{HELP[t.key]}</span></button></li>)}</ul>
  </section>
  return (
    <div className={`ml${wide ? ' is-wide' : ''}`} ref={ref}>
      <section className={`card ml-list${roomy ? '' : ' is-narrow'}`} aria-label="만들 목록" ref={listRef}>
        <SectionHead title="지금 기획하고 만드는 콘텐츠" count={all.length || undefined} right={<><Button kind="outline" size="sm" onClick={() => navigate(makePath('draft'))}>{MAKE_NAMES.draft}</Button> <Button kind="outline" size="sm" onClick={() => setEdit({ id: null, draft: emptyPlan() })}><Plus size={13} /> 기획 적기</Button></>} />
        {edit && !edit.id && <PlanForm key="new" id={null} start={edit.draft} close={close} />}
        {used.length > 1 && <div className="ml-kinds" role="group" aria-label="종류로 보기">
          <button type="button" aria-pressed={!kind} onClick={() => setKind('')}>전체 {all.length}</button>
          {used.map(k => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(kind === k ? '' : k)}>{k} {all.filter(r => r.kind === k).length}</button>)}
        </div>}
        {failed && <p className="rv-sub" role="alert">{failed} <Button kind="outline" size="sm" onClick={() => { plans.reload(); works.reload() }}>다시 불러오기</Button></p>}
        {!groups.length ? <Empty>{loading ? '불러오는 중' : '적어 둔 기획이 없습니다.'}</Empty> : <table>
          <thead><tr><th>콘텐츠</th>{roomy && <th className="ml-k">종류</th>}<th className="ml-s">상태</th><th className="ml-d">올릴 날</th></tr></thead>
          {groups.map(g => <tbody key={g.key}>
            <tr className="ml-g"><th colSpan={cols} scope="rowgroup"><b>{g.label}</b> <span>{g.rows.length}</span></th></tr>
            {g.rows.map(r => edit?.id && r.plan?.id === edit.id
              ? <tr key={r.key}><td colSpan={cols}><PlanForm key={edit.id} id={edit.id} start={edit.draft} close={close} /></td></tr>
              : <Row key={r.key} r={r} roomy={roomy} onEdit={p => setEdit({ id: p.id, draft: cleanPlan(p) })} />)}
          </tbody>)}
        </table>}
      </section>
      <div className="ml-side">
        {start}
        <RecentResults kind="reel" reviews={reviews} count={4} />
        <RecentResults kind="feed" reviews={reviews} count={4} />
        <p className="rv-sub">예전에 쓰던 글은 <Link to="/review?m=text">예전 글</Link>에 있습니다.</p>
      </div>
    </div>
  )
}

function Row({ r, roomy, onEdit }: { r: MakeRow; roomy: boolean; onEdit: (p: ContentPlan) => void }) {
  const outside = r.link.startsWith('https://')
  return (
    <tr>
      <td>
        {!r.link ? <b>{r.title}</b> : outside ? <a href={r.link} target="_blank" rel="noreferrer"><b>{r.title}</b></a> : <Link to={r.link}><b>{r.title}</b></Link>}
        <span className="ml-sub">{!roomy && <span className="ml-kin">{r.kind}</span>}{r.note && <span>{r.note}</span>}{r.plan && <button type="button" className="link-btn" onClick={() => onEdit(r.plan!)} aria-label={`${r.title} 고치기`}>고치기</button>}</span>
      </td>
      {roomy && <td className="ml-k">{r.kind}</td>}
      <td className="ml-s"><Badge tone={r.tone}>{r.state}</Badge></td>
      <td className="ml-d">{r.due_on ? <><span>{mdWithDay(r.due_on)}</span>{r.due_time && <span>{r.due_time}</span>}{!r.due_sure && <span className="ml-maybe">제안</span>}</> : <span className="ml-maybe">미정</span>}</td>
    </tr>
  )
}

function PlanForm({ id, start, close }: { id: string | null; start: PlanDraft; close: () => void }) {
  const { api } = useApp()
  const { run, busy } = useAction()
  const [p, setP] = useState(start)
  const set = (x: Partial<PlanDraft>) => setP(o => ({ ...o, ...x })), why = planProblem(p)
  return (
    <form className="ml-form" aria-label={id ? '기획 고치기' : '기획 적기'} onSubmit={async e => { e.preventDefault(); if (!why && await run(() => api.saveContentPlan(id, p), p.state === '완료' ? '끝난 기획은 목록에서 뺐습니다.' : '저장했습니다.')) close() }}>
      <Field label="제목" className="ml-full"><input className="input" value={p.title} maxLength={80} autoFocus onChange={e => set({ title: e.target.value })} /></Field>
      <Field label="종류"><select className="select" value={p.kind} onChange={e => set({ kind: e.target.value as PlanKind })}>{PLAN_KINDS.map(k => <option key={k}>{k}</option>)}</select></Field>
      <Field label="상태"><select className="select" value={p.state} onChange={e => set({ state: e.target.value as PlanState })}>{PLAN_STATES.map(k => <option key={k}>{k}</option>)}</select></Field>
      <Field label="올릴 날"><input className="input" type="date" value={p.due_on ?? ''} onChange={e => set({ due_on: e.target.value || null })} /></Field>
      <Field label="시각"><input className="input" type="time" value={p.due_time ?? ''} disabled={!p.due_on} onChange={e => set({ due_time: e.target.value || null })} /></Field>
      <Field label="메모" className="ml-full"><input className="input" value={p.note} maxLength={300} onChange={e => set({ note: e.target.value })} /></Field>
      <Field label="기획안 주소" className="ml-full"><input className="input" value={p.link} maxLength={500} placeholder="https://" onChange={e => set({ link: e.target.value })} /></Field>
      <div className="ml-full ml-act">
        <label><input type="checkbox" checked={p.due_sure} disabled={!p.due_on} onChange={e => set({ due_sure: e.target.checked })} /> 날짜가 확정됐습니다</label>
        <Button kind="outline" size="sm" onClick={close}>닫기</Button>
        <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !!why} title={why ?? undefined}>저장</button>
      </div>
    </form>
  )
}
