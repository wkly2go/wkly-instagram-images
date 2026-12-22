// 제작실 광고: 승인한 콘텐츠 → 광고 준비 → 관리자 승인 → 켜기 (2026-12-22 대표 '컨텐츠 제작실에서 광고 집행까지 가능하도록 만들어')
//  - 메타에는 늘 멈춤으로 먼저 만들고, 켜기는 관리자가 한 번 더. 하루와 월 한도는 서버가 메타 · 네이버의 지금 값으로 다시 셈
import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Copy, ExternalLink, Pause, Play, Plus, Trash2 } from 'lucide-react'
import { approveText } from '../../lib/adAutopilotApi'
import { friendlyError } from '../../lib/api'
import { useAction, useApp, useAsync } from '../../lib/app'
import { filesOf, isVideo, type Review } from '../../lib/contentReview'
import { relativeLabel, todayKey } from '../../lib/date'
import { useRouter } from '../../lib/router'
import { AD_AREAS, AD_CTAS, adDays, adManagerUrl, draftOf, draftProblem, isInstagram, newDraft, type AdStatus, type ContentAd, type ContentAdDraft } from '../../lib/studio/ads'
import { ask } from '../Ask'
import { Badge, Button, Empty, type Tone } from '../ui'

const TONE: Record<AdStatus, Tone> = { 준비: 'outline', '승인 요청': 'yellow', '만드는 중': 'yellow', 멈춤: 'gray', 켜짐: 'green', 실패: 'red', 내림: 'gray' }
const num = (n: number) => n.toLocaleString('ko-KR')
const md = (d: string | null) => (d ? `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}` : '')

export function ContentAds({ reviews }: { reviews: Review[] }) {
  const { api, version, me } = useApp()
  const { query, navigate } = useRouter()
  const { data: ads, loading, error, reload } = useAsync(() => api.contentAds(), [api, version], [] as ContentAd[])
  const limit = useAsync(() => (me.role === 'admin' ? api.autopilotStatus().catch(() => null) : Promise.resolve(null)), [api, version, me.role], null).data?.settings
  // 이 탭을 열 때 메타에서 성과를 받음 (서버가 10분에 한 번으로 줄임 · 실패해도 화면은 그대로)
  useEffect(() => {
    let live = true
    api.refreshContentAds().then(n => { if (live && n) reload() }).catch(() => undefined)
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api])
  const ready = reviews.filter(r => r.status === '승인' || r.status === '게시함')
  const make = query.get('new'), of = ready.find(r => r.id === make)
  const id = query.get('ad'), copied = ads.find(a => a.id === query.get('copy'))
  const [wide] = useState(() => window.matchMedia('(min-width: 1000px)').matches)
  const open = make ? null : ads.find(a => a.id === id) ?? (wide && !id ? ads[0] ?? null : null)
  const title = (a: ContentAd) => reviews.find(r => r.id === a.review_id)?.title ?? '지운 콘텐츠'
  return (
    <div className={`rv-cols st-ads${id || make ? ' has-pick' : ''}`}>
      <section className="rv-list" aria-label="광고 목록">
        <Button kind="outline" size="sm" className="st-new" disabled={!ready.length} onClick={() => navigate(`/review?s=ads&new=${ready[0].id}`)}><Plus size={13} /> 광고 준비</Button>
        {error ? <p className="rv-sub">{error} <Button kind="outline" size="sm" onClick={reload}>다시 불러오기</Button></p>
          : ads.length ? <ul>{ads.map(a => (
            <li key={a.id}><button type="button" className={`rv-row${a.id === open?.id ? ' on' : ''}`} aria-current={a.id === open?.id || undefined} onClick={() => navigate(`/review?s=ads&ad=${a.id}`)}>
              <span><b>{title(a)}</b><span className="rv-sub">{a.start_date && <span>{md(a.start_date)} – {md(a.end_date)}</span>}{a.daily_budget && <> · <span>하루 {num(a.daily_budget)}</span></>}</span></span>
              <Badge tone={TONE[a.status]}>{a.status}</Badge>
            </button></li>
          ))}</ul> : <Empty>{loading ? '불러오는 중' : ready.length ? '준비한 광고가 없습니다.' : '승인한 콘텐츠가 생기면 광고를 준비할 수 있습니다.'}</Empty>}
        {limit && (limit.daily_cap || limit.monthly_cap) ? <p className="rv-sub st-limit"><span>한도 하루 {num(limit.daily_cap)}</span> · <span>한 달 {num(limit.monthly_cap)}</span><br />메타와 네이버를 합쳐 셉니다.</p> : null}
      </section>
      <section className="rv-main" aria-label="광고">
        {of ? <AdForm key={`new-${of.id}-${copied?.id ?? ''}`} ad={null} from={copied ?? null} review={of} ready={ready} onPick={r => navigate(`/review?s=ads&new=${r}`)} onDone={a => navigate(a ? `/review?s=ads&ad=${a}` : '/review?s=ads')} />
          : open ? <AdView key={open.id} ad={open} review={reviews.find(r => r.id === open.review_id) ?? null} onBack={() => navigate('/review?s=ads')} />
          : id && !loading ? <Empty>지웠거나 찾을 수 없는 광고입니다.</Empty>
          : <div className="rv-guide"><b>승인한 콘텐츠로 광고를 준비합니다.</b><span>팀원이 내용과 예산을 적어 승인을 요청하면, 메타에 멈춤으로 만들고, 대표가 총액과 기간을 보고 최종 승인해야 켜집니다. 그 전에는 광고비가 나가지 않습니다.</span></div>}
      </section>
    </div>
  )
}

function AdView({ ad, review, onBack }: { ad: ContentAd; review: Review | null; onBack: () => void }) {
  const { api, me, toast, bump } = useApp()
  const { navigate } = useRouter()
  const { run, busy } = useAction()
  const [edit, setEdit] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const admin = me.role === 'admin', boss = admin && me.title === '대표', name = review?.title ?? '지운 콘텐츠'
  const draftish = ad.status === '준비' || ad.status === '실패'
  const problem = draftProblem(ad, review?.posted_url ?? null, todayKey())
  const over = !!ad.end_date && ad.end_date < todayKey()
  const live = review?.status === '승인' || review?.status === '게시함'
  if (review && live && (edit || (ad.status === '준비' && problem))) return <AdForm ad={ad} from={ad} review={review} ready={[review]} onDone={() => setEdit(false)} onBack={onBack} />
  const total = adDays(ad) * (ad.daily_budget ?? 0)
  const make = () => run(async () => { if (ad.status === '준비') await api.requestContentAd(ad.id); await api.createContentAd(ad.id) }, '메타에 멈춤으로 만들었습니다. 미리 본 뒤 켜 주세요.')
  // 광고비 최종 승인: 서버가 메타의 지금 값으로 센 총액과 기간을 보여 주고, 그 총액으로 승인해야 켜짐
  const launch = async () => {
    try {
      let r = await api.launchContentAd(ad.id)
      while (r.confirm) { if (!(await ask(approveText(name, r.confirm)))) return; r = await api.launchContentAd(ad.id, r.confirm.total) }
      toast('광고를 켰습니다.')
      bump()
    } catch (e) { toast(friendlyError(e)) }
  }
  const remove = async () => { if (await ask(`'${name}' 광고를 지울까요? '지운 자료'에서 되돌릴 수 있습니다.`)) if (await run(() => api.removeContentAd(ad.id), '지웠습니다.')) onBack() }
  const rows: [string, string][] = [
    ['광고 방식', ad.source === '게시물' ? '올린 게시물 그대로' : '새 광고로 만들기'], ['목적', ad.goal === '트래픽' ? '홈페이지 방문' : '많은 사람에게 보이기'],
    ['열 주소', ad.landing_url], ...(ad.source === '새 광고' ? [['제목', ad.headline], ['문구', ad.body]] as [string, string][] : []), ['단추', ad.cta],
    ['보일 사람', [ad.area, ad.gender === '모두' ? '' : ad.gender, `${ad.age_min}세부터 ${ad.age_max === 65 ? '65세 이상까지' : `${ad.age_max}세까지`}`].filter(Boolean).join(', ')],
    ['기간', `${md(ad.start_date)} – ${md(ad.end_date)} (${adDays(ad)}일)`], ['하루 예산', num(ad.daily_budget ?? 0)], ['전체 예산', num(total)],
  ]
  return (
    <article className="rv-detail">
      <header><button type="button" className="icon-btn rv-back" onClick={onBack} aria-label="목록으로"><ArrowLeft size={18} /></button><h2>{name}</h2><Badge tone={TONE[ad.status]}>{ad.status}</Badge></header>
      {ad.note && ad.status === '준비' && <p className="st-note"><b>고칠 점</b> {ad.note}</p>}
      {ad.error && ad.status === '실패' && <p className="st-note" role="alert"><b>메타에 만들지 못했습니다.</b> {ad.error}</p>}
      {over && ad.status !== '켜짐' && <p className="st-note">기간이 지났습니다. 다시 하려면 복사해서 날짜를 새로 정해 주세요.</p>}
      {ad.stats && (
        <dl className="st-stats">{([['노출', ad.stats.impressions], ['본 사람', ad.stats.reach], ['링크 클릭', ad.stats.clicks], ['쓴 광고비', ad.stats.spend], ['문의', ad.stats.leads]] as const).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{num(v)}</dd></div>)}
          {ad.stats_at && <p className="rv-sub">메타에서 받음 <span>{relativeLabel(ad.stats_at)}</span></p>}</dl>
      )}
      {review && <AdPicture review={review} />}
      <dl className="st-facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{k === '열 주소' && /^https:\/\//.test(v) ? <a href={v} target="_blank" rel="noreferrer">{v}</a> : v}</dd></div>)}</dl>
      <div className="rv-more">
        {ad.meta_campaign_id && <a className="btn btn-outline btn-sm" href={adManagerUrl(ad.meta_campaign_id)} target="_blank" rel="noreferrer"><ExternalLink size={13} /> 메타에서 미리 보기</a>}
        {review && live && (draftish || ad.status === '승인 요청') && <Button kind="outline" size="sm" disabled={busy} onClick={() => setEdit(true)}>고치기</Button>}
        {review && live && !draftish && <Button kind="outline" size="sm" onClick={() => navigate(`/review?s=ads&new=${ad.review_id}&copy=${ad.id}`)}><Copy size={13} /> 복사</Button>}
        {ad.status !== '켜짐' && ad.status !== '만드는 중' && (admin || ad.created_by === me.id) && <Button kind="outline" size="sm" disabled={busy} onClick={() => void remove()}><Trash2 size={13} /> 지우기</Button>}
      </div>
      {note != null ? (
        <footer className="rv-decide"><textarea className="input" rows={3} autoFocus maxLength={500} value={note} aria-label="고칠 점" placeholder="고칠 점을 적어 주세요" onChange={e => setNote(e.target.value)} /><Button kind="outline" onClick={() => setNote(null)}>취소</Button><Button kind="primary" disabled={busy || !note.trim()} onClick={() => void run(() => api.returnContentAd(ad.id, note), '돌려보냈습니다.').then(ok => { if (ok) setNote(null) })}>돌려보내기</Button></footer>
      ) : (
        <footer className="rv-decide">
          {ad.status === '승인 요청' && !admin && <span className="rv-sub">관리자의 승인을 기다리고 있습니다.</span>}
          {admin && (draftish || ad.status === '승인 요청') && <span className="rv-sub">멈춘 채로 만들어져 광고비는 나가지 않습니다.</span>}
          {ad.status === '만드는 중' && <span className="rv-sub">메타에 만들고 있습니다.</span>}
          {ad.status === '멈춤' && !boss && <span className="rv-sub">대표가 최종 승인하면 켜집니다.</span>}
          {draftish && !admin && <Button kind="primary" disabled={busy || !!problem || !live} onClick={() => void run(() => api.requestContentAd(ad.id), '승인을 요청했습니다.')}>승인 요청</Button>}
          {admin && ad.status === '승인 요청' && <Button kind="outline" disabled={busy} onClick={() => setNote('')}>돌려보내기</Button>}
          {admin && (draftish || ad.status === '승인 요청') && <Button kind="primary" disabled={busy || !!problem || !live} onClick={() => void make()}>{busy ? '만드는 중' : ad.status === '실패' ? '다시 만들기' : '메타에 만들기'}</Button>}
          {boss && ad.status === '멈춤' && <Button kind="primary" disabled={busy || over || !live} onClick={() => void launch()}><Play size={16} /> 최종 승인하고 켜기</Button>}
          {ad.status === '켜짐' && <Button kind="outline" disabled={busy} onClick={() => void run(() => api.pauseContentAd(ad.id), '광고를 껐습니다.')}><Pause size={16} /> 끄기</Button>}
        </footer>
      )}
    </article>
  )
}

/** 승인하는 사람이 무엇이 나가는지 보고 누르게: 광고로 나갈 사진 · 영상 */
function AdPicture({ review }: { review: Review }) {
  const { api } = useApp()
  const files = useMemo(() => { const all = filesOf(review, review.version).filter(f => f.path), film = all.filter(isVideo); return film.length ? film : all }, [review])
  const urls = useAsync(() => Promise.all(files.map(f => api.reviewFileUrl(f))), [api, files], [] as string[]).data
  if (!files.length) return null
  return <div className="st-adpics" aria-label="광고로 나갈 파일">{files.map((f, i) => urls[i] ? isVideo(f) ? <video key={f.id} src={urls[i]} controls playsInline preload="metadata" aria-label={f.name} /> : <img key={f.id} src={urls[i]} alt={f.name} /> : <span key={f.id} />)}</div>
}

function AdForm({ ad, from, review, ready, onPick, onDone, onBack }: { ad: ContentAd | null; from: ContentAd | null; review: Review; ready: Review[]; onPick?: (id: string) => void; onDone: (id: string | null) => void; onBack?: () => void }) {
  const { api, toast } = useApp()
  const { run, busy } = useAction()
  const today = todayKey()
  const [d, setD] = useState<ContentAdDraft>(() => {
    const fresh = newDraft(review, today)
    if (!from) return fresh
    return ad ? draftOf(from) : { ...draftOf(from), start_date: fresh.start_date, end_date: fresh.end_date }
  })
  const set = <K extends keyof ContentAdDraft>(k: K, v: ContentAdDraft[K]) => setD(x => ({ ...x, [k]: v }))
  const files = useMemo(() => filesOf(review, review.version), [review])
  const film = files.some(isVideo), problem = draftProblem(d, review.posted_url, today), days = adDays(d)
  const save = async (check: boolean) => {
    if (check && problem) { toast(problem); return }
    const id = ad?.id ?? crypto.randomUUID()
    if (await run(() => api.saveContentAd(id, review.id, { ...d, landing_url: d.landing_url.trim() }), '저장했습니다.')) onDone(id)
  }
  return (
    <form className="rv-up st-adform" onSubmit={e => { e.preventDefault(); void save(true) }}>
      <h2>{onBack && <button type="button" className="icon-btn rv-back" onClick={onBack} aria-label="목록으로"><ArrowLeft size={18} /></button>}광고 준비</h2>
      <label>콘텐츠<select className="select" value={review.id} disabled={!onPick} onChange={e => onPick?.(e.target.value)}>{ready.map(r => <option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
      <div className="st-two">
        <label>광고 방식<select className="select" value={d.source} onChange={e => set('source', e.target.value as ContentAdDraft['source'])}><option value="게시물" disabled={!isInstagram(review.posted_url)}>올린 게시물 그대로</option><option value="새 광고">새 광고로 만들기</option></select></label>
        <label>목적<select className="select" value={d.goal} onChange={e => set('goal', e.target.value as ContentAdDraft['goal'])}><option value="트래픽">홈페이지 방문</option><option value="인지도">많은 사람에게 보이기</option></select></label>
      </div>
      <p className="rv-sub">{d.source === '게시물' ? '인스타그램에 올린 게시물이 그대로 광고로 나가고 좋아요와 댓글이 이어집니다.' : film ? '승인한 릴스 영상이 광고로 나갑니다.' : `승인한 사진 ${files.length}장이 광고로 나갑니다. 자리에 따라 사진 위아래가 잘릴 수 있습니다.`}</p>
      <label>눌렀을 때 열 주소<input className="input" type="url" inputMode="url" maxLength={500} placeholder="https://" value={d.landing_url} onChange={e => set('landing_url', e.target.value)} /></label>
      {d.source === '새 광고' && <><label>광고 제목<input className="input" maxLength={40} value={d.headline} onChange={e => set('headline', e.target.value)} /></label>
        <label>광고 문구<textarea className="input" rows={4} maxLength={1000} value={d.body} onChange={e => set('body', e.target.value)} /></label></>}
      <div className="st-two">
        <label>단추<select className="select" value={d.cta} onChange={e => set('cta', e.target.value)}>{AD_CTAS.map(c => <option key={c}>{c}</option>)}</select></label>
        <label>지역<select className="select" value={d.area} onChange={e => set('area', e.target.value)}>{AD_AREAS.map(c => <option key={c}>{c}</option>)}</select></label>
      </div>
      <div className="st-two">
        <label>성별<select className="select" value={d.gender} onChange={e => set('gender', e.target.value as ContentAdDraft['gender'])}>{['모두', '여성', '남성'].map(c => <option key={c}>{c}</option>)}</select></label>
        <div className="st-two"><label>나이 (부터)<select className="select" value={d.age_min} onChange={e => set('age_min', Number(e.target.value))}>{[18, 20, 25, 30, 35, 40, 45, 50, 55, 60].map(n => <option key={n}>{n}</option>)}</select></label><label>나이 (까지)<select className="select" value={d.age_max} onChange={e => set('age_max', Number(e.target.value))}>{[24, 29, 34, 39, 45, 49, 54, 59, 65].map(n => <option key={n} value={n}>{n === 65 ? '65 이상' : n}</option>)}</select></label></div>
      </div>
      <div className="st-two">
        <label>시작하는 날<input className="input" type="date" min={ad ? undefined : today} value={d.start_date ?? ''} onChange={e => set('start_date', e.target.value || null)} /></label>
        <label>끝나는 날<input className="input" type="date" min={d.start_date ?? today} value={d.end_date ?? ''} onChange={e => set('end_date', e.target.value || null)} /></label>
      </div>
      <label>하루 예산<input className="input st-money" inputMode="numeric" placeholder="예: 10,000" value={d.daily_budget ? num(d.daily_budget) : ''} onChange={e => set('daily_budget', Math.min(10_000_000, Number(e.target.value.replace(/\D/g, ''))) || null)} /></label>
      <p className="st-total">{days && d.daily_budget ? <>전체 {days}일 동안 최대 <b>{num(days * d.daily_budget)}</b></> : '기간과 하루 예산을 정하면 전체 금액이 나옵니다.'}</p>
      {problem && <p className="rv-sub" role="status">{problem}</p>}
      <div className="rv-up-btns"><Button kind="outline" type="button" disabled={busy} onClick={() => (ad && ad.status !== '준비' ? onDone(ad.id) : onBack ? onBack() : onDone(null))}>취소</Button>{problem && <Button kind="outline" type="button" disabled={busy} onClick={() => void save(false)}>쓰던 대로 저장</Button>}<Button kind="primary" type="submit" disabled={busy || !!problem}>저장</Button></div>
    </form>
  )
}
