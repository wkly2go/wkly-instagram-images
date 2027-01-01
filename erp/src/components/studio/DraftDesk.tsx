// 제작실 › 저절로 쓴 원고 (2026-12-26 대표 '제작소 원고작성 자동화도 만들어' · 함수 auto-writer · DB auto_drafts)
//  홈페이지 글은 만든 콘텐츠의 자료를 정해진 짜임으로 옮겨 저절로(AI 없음), 트렌드 원고는 사람이 쓰거나 'AI로 원고 쓰기'를 누른 날만 (2026-12-30). 홈페이지에 저절로 올리는 단추를 만들지 말 것
import { useEffect, useState } from 'react'
import { ArrowLeft, Check, Copy, ExternalLink, PenLine, RotateCcw, Sparkles, X } from 'lucide-react'
import { boardOf, postIssues, postText, type PostDoc } from '../../../supabase/functions/auto-writer/rules.ts'
import { toHtml } from '../../../supabase/functions/backlink-writer/rules.ts'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { mdWithDay } from '../../lib/interviews'
import { Link, useRouter } from '../../lib/router'
import type { AutoDesk, AutoSlot } from '../../lib/studio/autoWeekApi'
import { ASK_WEEK, sortDrafts, type Draft, type DraftStatus } from '../../lib/studio/draftApi'
import { todayKst } from '../../lib/interviews'
import { emptyTrend } from '../../lib/studio/trendArticle'
import { lineName } from '../../lib/studio/weekPlan'
import { ask } from '../Ask'
import { Badge, Button, Empty, Field, ViewTabs, type Tone } from '../ui'
import './BacklinkDesk.css'
import './DraftDesk.css'

const TONE: Record<DraftStatus, Tone> = { '대기': 'gray', '쓰는 중': 'gray', '확인 대기': 'yellow', '고칠 것': 'red', 확인함: 'green', 게시함: 'gray', 내림: 'gray' }
const STEPS = ['조사', '확인', '쓰기', '카드'] as const
const STEP_TEXT = { 조사: '주제와 자료 찾기', 확인: '출처를 열어 사실 대조', 쓰기: '원고 쓰기', 카드: '캐러셀 글 쓰기' }
type Tab = 'post' | 'trend'
type Run = (work: () => Promise<string>) => Promise<boolean>
const SOON: DraftStatus[] = ['대기', '쓰는 중']
const LOOK: DraftStatus[] = ['확인 대기', '고칠 것']

export default function DraftDesk() {
  const { api, version, bump, toast } = useApp()
  const { query, navigate } = useRouter()
  const [again, setAgain] = useState(0), [busy, setBusy] = useState(false)
  const { data: desk } = useAsync(() => api.autoDesk(), [api, version], null as AutoDesk | null)
  const { data: list, loading, error, reload } = useAsync(() => api.listDrafts(), [api, version, again], [] as Draft[])
  const writing = list.some(d => d.status === '쓰는 중')
  // 쓰는 동안에만 20초마다 다시 읽는다
  useEffect(() => {
    if (!writing) return
    const t = setInterval(() => { if (!document.hidden) setAgain(n => n + 1) }, 20_000)
    return () => clearInterval(t)
  }, [writing])
  const run: Run = async work => {
    setBusy(true)
    try { toast(await work()); return true } catch (e) { toast(friendlyError(e)); return false } finally { setBusy(false); bump() }
  }
  const id = query.get('d'), asked = list.find(d => d.id === id)
  const tab: Tab = asked ? asked.kind : query.get('dt') === 'trend' ? 'trend' : 'post'
  // 맡기지 않은 '대기'는 저절로 쓰지 않으니 목록 대신 '원고가 없는 날'에
  const real = list.filter(d => d.kind === 'post' || d.status !== '대기' || d.asked_at)
  const shown = sortDrafts(real.filter(d => d.kind === tab)), open = asked ?? (id ? null : shown[0] ?? null)
  const look = (k: Tab) => list.filter(d => d.kind === k && LOOK.includes(d.status)).length || undefined
  if (error) return <p className="rv-sub" role="alert">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
  return (
    <div className="bl dr">
      <section className="bl-top" aria-label="원고 자동 작성">
        <div>
          <h2>원고 자동 작성 {desk ? (desk.make ? '켜짐' : '꺼짐') : ''}</h2>
          <p className="rv-sub">홈페이지 글은 만든 콘텐츠의 자료로 저절로 씁니다. {desk?.trend ? '트렌드 원고도 나흘 앞까지 저절로 쓰고, 직접 쓴 날은 건너뜁니다.' : '트렌드 원고는 직접 쓰거나 AI에게 맡깁니다.'}</p>
          <p className="rv-sub">켜고 끄기는 <Link to="/review?s=make">한 주 콘텐츠</Link>의 자동 만들기와 같습니다.</p>
        </div>
        <Button kind="outline" size="sm" onClick={() => navigate('/review?m=trend')}>트렌드 원고 전체</Button>
      </section>
      <ViewTabs<Tab> label="저절로 쓴 원고" active={tab} onPick={k => navigate(`/review?m=draft${k === 'trend' ? '&dt=trend' : ''}`)} items={[{ key: 'post', label: '홈페이지 글', count: look('post') }, { key: 'trend', label: '트렌드 나우', count: look('trend') }]} />
      {tab === 'trend' && desk && <NoTrend desk={desk} list={real} busy={busy} run={run} />}
      <div className={`bl-cols${id ? ' has-open' : ''}`}>
        <div className="bl-left"><ul className="bl-list" aria-label="원고 목록">
          {shown.map(d => <li key={d.id}><button type="button" className={`rv-row${d.id === open?.id ? ' on' : ''}`} aria-current={d.id === open?.id || undefined} onClick={() => navigate(`/review?m=draft&d=${d.id}`)}>
            <span><b>{d.title || (d.status === '쓰는 중' ? `${STEP_TEXT[d.stage as keyof typeof STEP_TEXT] ?? '쓰는 중'}` : '쓸 차례')}</b><span className="rv-sub"><span>{mdWithDay(d.day)}</span> · <span>{lineName(d.line, d.form)}</span></span></span>
            <Badge tone={TONE[d.status]}>{d.status}</Badge>
          </button></li>)}
          {!shown.length && <li><Empty>{loading ? '불러오는 중' : tab === 'trend' ? '아직 AI가 쓴 트렌드 원고가 없습니다.' : '아직 쓴 글이 없습니다. 한 주 콘텐츠가 만들어지면 이어서 씁니다.'}</Empty></li>}
        </ul></div>
        <section className="bl-main" aria-label="원고 보기">
          {open ? <One key={`${open.id}-${open.revision}-${open.status}`} d={open} may={!!desk?.reviewer} busy={busy} run={run} back={() => navigate(`/review?m=draft${tab === 'trend' ? '&dt=trend' : ''}`)} /> : <Empty>{loading ? '불러오는 중' : '왼쪽에서 원고를 고르세요.'}</Empty>}
        </section>
      </div>
    </div>
  )
}

/** 원고가 없는 날: 저절로 쓰기 전에 직접 쓰거나 AI 에게 먼저 맡긴다. 맡기는 것은 한 주에 세 편까지(관리자는 예외 · DB auto_draft_room) */
function NoTrend({ desk, list, busy, run }: { desk: AutoDesk; list: Draft[]; busy: boolean; run: Run }) {
  const { api, me, version } = useApp()
  const { navigate } = useRouter()
  const today = todayKst()
  const { data } = useAsync(async () => { const [slots, heads] = await Promise.all([api.autoSlots(today, new Date(Date.parse(today) + 14 * 86_400_000).toISOString().slice(0, 10)), api.listTrends()]); return { slots, heads } }, [api, version, today], null as { slots: AutoSlot[]; heads: { publish_on: string | null }[] } | null)
  if (!data) return null
  const monday = new Date(Date.parse(today) - (new Date(today).getUTCDay() + 6) % 7 * 86_400_000).toISOString().slice(0, 10)
  const days = data.slots.filter(s => s.line === 'trend' && !s.studio && s.day > today && s.status === '자료 기다림' && !data.heads.some(h => h.publish_on === s.day) && !list.some(d => d.kind === 'trend' && d.day === s.day)).map(s => s.day).sort()
  const used = list.filter(d => d.kind === 'trend' && d.asked_at && new Date(Date.parse(d.asked_at) + 9 * 3600_000).toISOString().slice(0, 10) >= monday).length, full = used >= ASK_WEEK && me?.role !== 'admin'
  if (!days.length) return null
  const write = (day: string) => run(async () => { const id = crypto.randomUUID(); await api.saveTrend(id, 0, day, emptyTrend(today)); navigate(`/review?m=trend&trend=${id}`); return '빈 원고를 열었습니다.' })
  return (
    <section className="dr-none" aria-label="원고가 없는 날">
      <h3>원고가 없는 날 {days.length}일 <span className="rv-sub">{desk.trend ? '나흘 앞부터 저절로 씁니다' : `이번 주 AI ${used} / ${ASK_WEEK}편`}</span></h3>
      <ul>{days.map(day => <li key={day}><b>{mdWithDay(day)}</b><span className="bl-btns">
        <Button kind="outline" size="sm" disabled={busy} onClick={() => void write(day)}><PenLine size={13} /> 직접 쓰기</Button>
        {desk.reviewer && <Button kind="outline" size="sm" disabled={busy || full} onClick={() => void run(async () => { await api.askTrend(day); return '맡겼습니다. 15분 안에 쓰기 시작합니다.' })}><Sparkles size={13} /> AI로 원고 쓰기</Button>}
      </span></li>)}</ul>
    </section>
  )
}

function One({ d, may, busy, run, back }: { d: Draft; may: boolean; busy: boolean; run: Run; back: () => void }) {
  const { api, toast } = useApp()
  const { navigate } = useRouter()
  const [edit, setEdit] = useState<PostDoc | null>(null), [note, setNote] = useState(''), [url, setUrl] = useState('')
  const post = d.kind === 'post' ? d.doc : null, soon = SOON.includes(d.status)
  const copy = async () => {
    if (!post) return
    const plain = postText(post)
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'text/html': new Blob([toHtml(plain)], { type: 'text/html' }), 'text/plain': new Blob([plain.replace(/^## /gm, '')], { type: 'text/plain' }) })])
      toast('본문을 복사했습니다. 홈페이지 글쓰기 화면에 붙여 넣으세요.')
    } catch { toast('복사하지 못했습니다. 본문을 직접 골라 복사해 주세요.') }
  }
  const rewrite = async () => {
    if (d.title && !(await ask('다시 쓸까요? 지금 글은 새 글로 바뀝니다.'))) return
    await run(async () => { await api.setDraft(d.id, '다시 쓰기', { note }); return '다시 쓰기로 했습니다. 15분 안에 시작합니다.' })
  }
  const drop = async () => { if (await ask('이 원고를 쓰지 않을까요? 목록에서 빠집니다.') && await run(async () => { await api.setDraft(d.id, '내림'); return '목록에서 뺐습니다.' })) back() }
  return (
    <>
      <header className="bl-head">
        <button type="button" className="icon-btn bl-back" aria-label="목록으로" onClick={back}><ArrowLeft size={18} /></button>
        <div><h2>{d.title || (d.status === '쓰는 중' ? '원고를 쓰고 있습니다' : '아직 쓰지 않았습니다')}</h2>
          <p className="rv-sub"><span>{mdWithDay(d.day)} 공개</span> · <span>{lineName(d.line, d.form)}</span> · <span>홈페이지 {boardOf(d.line)}</span></p></div>
        {may && post && !soon && d.status !== '게시함' && !edit && <Button kind="outline" size="sm" disabled={busy} onClick={() => setEdit(post)}><PenLine size={13} /> 직접 고치기</Button>}
      </header>
      {d.error && <p className={soon ? 'rv-sub' : 'bl-bad'}>{d.error}</p>}
      {soon && <ol className="dr-steps">{(d.kind === 'trend' ? STEPS : (['쓰기'] as const)).map(s => { const at = STEPS.indexOf(d.stage as typeof STEPS[number]), me = STEPS.indexOf(s); return <li key={s} className={me === at ? 'now' : undefined}>{me < at ? <Check size={14} aria-label="끝남" /> : <i aria-hidden="true" />}<span>{d.kind === 'post' ? '만든 콘텐츠의 자료로 글 쓰기' : STEP_TEXT[s]}</span></li> })}</ol>}
      <div className="bl-body">
        {edit ? <div className="bl-edit">
          <Field label="제목"><input className="input" value={edit.title} maxLength={60} onChange={e => setEdit({ ...edit, title: e.target.value })} /></Field>
          <Field label="첫 문단"><textarea className="input" rows={3} value={edit.lead} onChange={e => setEdit({ ...edit, lead: e.target.value })} /></Field>
          <Field label="본문 (소제목은 줄 앞에 ##)"><textarea className="input" rows={20} value={edit.body} onChange={e => setEdit({ ...edit, body: e.target.value })} /></Field>
          <div className="bl-btns"><Button kind="outline" size="sm" onClick={() => setEdit(null)}>그만두기</Button><Button kind="primary" size="sm" disabled={busy || !edit.title.trim() || !edit.body.trim()} onClick={() => void run(async () => { const left = postIssues(edit); await api.saveDraft(d.id, d.revision, edit, left); return left.length ? `저장했습니다. 고칠 것 ${left.length}가지가 남았습니다.` : '저장했습니다. 고칠 것이 없습니다.' })}>저장하고 다시 검사</Button></div>
        </div> : post ? <article className="bl-text" aria-label="본문">
          <p className="dr-lead">{post.lead}</p>
          {post.info.length > 0 && <dl className="dr-info">{post.info.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
          <div className="bl-text" dangerouslySetInnerHTML={{ __html: toHtml(post.body) }} />
          {post.tags.length > 0 && <p className="rv-sub">검색어: {post.tags.join(', ')}</p>}
        </article> : <Facts d={d} />}
        <aside className="bl-side">
          {d.kind === 'trend' && d.article_id && <section><h3>다음에 할 일</h3>
            <p className="rv-sub">이 원고로 홈페이지 글과 캐러셀 9장을 만듭니다. 캐러셀은 한 주 콘텐츠에서 확인하고 배포합니다.</p>
            <Button kind="primary" size="sm" onClick={() => navigate(`/review?m=trend&trend=${d.article_id}`)}>원고 읽고 고치기</Button>
            {may && d.status === '확인 대기' && <Button kind="outline" size="sm" disabled={busy} onClick={() => void run(async () => { await api.setDraft(d.id, '확인함'); return '확인했습니다.' })}>읽었고 맞습니다</Button>}</section>}
          {may && post && d.status === '확인 대기' && <section><h3>확인</h3><p className="rv-sub">끝까지 읽고 사실이 맞으면 눌러 주세요.</p>
            <Button kind="primary" size="sm" disabled={busy || !!edit} onClick={() => void run(async () => { await api.setDraft(d.id, '확인함'); return '확인했습니다. 이제 홈페이지에 올릴 수 있습니다.' })}>확인함</Button></section>}
          {post && d.status === '확인함' && <section><h3>홈페이지에 올리기</h3><ol className="bl-steps">
            <li><span>제목과 본문을 옮깁니다.</span><Button kind="outline" size="sm" onClick={() => void navigator.clipboard.writeText(post.title).then(() => toast('제목을 복사했습니다.'), () => toast('복사하지 못했습니다.'))}><Copy size={13} /> 제목 복사</Button><Button kind="outline" size="sm" onClick={() => void copy()}><Copy size={13} /> 본문 복사</Button></li>
            {may && <li><Field label="올린 글 주소"><input className="input" type="url" value={url} placeholder="https://www.thewklyn.com/" onChange={e => setUrl(e.target.value)} /></Field><Button kind="primary" size="sm" disabled={busy || !url.trim()} onClick={() => void run(async () => { await api.setDraft(d.id, '게시함', { url: url.trim() }); return '올린 글로 적었습니다.' })}>올렸음</Button></li>}
          </ol></section>}
          {d.url && <section><h3>올린 글</h3><p><a href={d.url} target="_blank" rel="noreferrer"><ExternalLink size={13} aria-hidden="true" /> 홈페이지에서 열기</a></p></section>}
          {!soon && <section><h3>검사</h3>{d.checks.length ? <ul className="bl-checks dr-one">{d.checks.map(c => <li key={c} className="bad"><X size={14} aria-label="고칠 것" /><span>{c}</span></li>)}</ul> : <p className="rv-sub">{d.kind === 'trend' ? '사실마다 출처 두 곳을 열어 대조했습니다.' : '자료에 없는 숫자, 금액, 상투적인 말이 없습니다.'}</p>}</section>}
          {post && post.photos.length > 0 && <section><h3>같이 올릴 사진 {post.photos.length}장</h3><ul className="dr-pics">{post.photos.map(p => <li key={p.url}><a href={p.url} target="_blank" rel="noreferrer"><img src={p.url} alt={p.alt} loading="lazy" /></a></li>)}</ul></section>}
          {may && !edit && !(d.kind === 'trend' && d.article_id) && !['쓰는 중', '게시함'].includes(d.status) && <section><h3>AI로 다시 쓰기</h3>
            <textarea className="input" rows={3} maxLength={600} value={note} aria-label="고칠 점" placeholder="고칠 점을 적습니다. 비워 두면 처음부터 다시 씁니다." onChange={e => setNote(e.target.value)} />
            <div className="bl-btns"><Button kind="outline" size="sm" disabled={busy} onClick={() => void drop()}>쓰지 않기</Button><Button kind="outline" size="sm" disabled={busy} onClick={() => void rewrite()}><RotateCcw size={13} /> AI로 다시 쓰기</Button></div></section>}
        </aside>
      </div>
    </>
  )
}

/** 트렌드 원고가 딛고 선 사실과 출처 */
function Facts({ d }: { d: Draft }) {
  const t = d.topic
  if (!t) return <p className="rv-sub">{d.kind === 'trend' ? '주제가 정해지면 사실과 출처가 여기에 보입니다.' : '글이 나오면 여기에 보입니다.'}</p>
  return (
    <div className="dr-facts">
      <p className="dr-lead">{t.angle}</p>
      <h3>대조한 사실 {t.facts.length}가지</h3>
      <ol>{t.facts.map(f => <li key={f.text}><p>{f.text}</p><p className="rv-sub">{f.proofs.map((p, i) => <span key={p.url}>{i > 0 && ', '}{/^https:\/\//.test(p.url) ? <a href={p.url} target="_blank" rel="noreferrer">{p.outlet}</a> : p.outlet} {p.date.replaceAll('-', '.')}</span>)}</p></li>)}</ol>
    </div>
  )
}
