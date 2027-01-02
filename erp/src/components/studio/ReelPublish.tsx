// 검수함 › 릴스 · 피드 › '배포하기' (피드는 인스타그램에만)
// (2026-12-24 대표 '이트라넷에 배포하기 버튼도 만들어') — 채널 · 글을 한 번 보고 누르면 세 채널에 올라간다
// 검수자에게만 보이고 서버(reel-publish)도 다시 확인한다. 누르면 더 묻지 않고 바로 올라간다(대표 '배포하기 누르면 바로 배포되는 시스템으로'). 저절로 올리는 예약은 붙이지 말 것(하루 한도를 넘은 채널만 여기서 보여 준 날짜로 예약). 체험 모드는 아무 데도 올리지 않음
import { useEffect, useState } from 'react'
import { ExternalLink, Send } from 'lucide-react'
import { Button } from '../ui'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { useRouter } from '../../lib/router'
import { filmNotes } from '../../lib/studio/weekTodo'
import type { VideoPlan } from '../../lib/videoEdits'
import { FacesCheck } from './FacesCheck'
import { LabNote } from './LabNote'
import { LegalResult } from './LegalResult'
import { filesOf, type Review } from '../../lib/contentReview'
import { bodyFor, busyPost, lastPosts, publishProblem, publishTo, slotText, SERVICE_NAME, type Channel, type PublishLinks, type ReelPost, type Service } from '../../lib/reelPublish'

const STATE: Record<ReelPost['status'], string> = { 준비: '파일을 옮기는 중', '올리는 중': '올리는 중', 예약: '예약', 올림: '배포완료', 실패: '올리지 못함', '확인 필요': '확인 필요' }

/** 채널마다 어디까지 됐는지 */
export function PostList({ posts }: { posts: ReelPost[] }) {
  return <ul className="rp-state" aria-live="polite">
    {lastPosts(posts).map(p => <li key={p.id} className={p.status === '실패' || p.status === '확인 필요' ? 'bad' : undefined}>
      <span><b>{SERVICE_NAME[p.service]}</b> <span>{p.account}</span></span>
      <span className="rp-now">{p.status === '예약' && p.due_at ? `${slotText(p.due_at)} 공개 예약` : STATE[p.status]}</span>
      {p.url && <a className="rv-link" href={p.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> 게시물 열기</a>}
      {p.error && <p>{p.error}</p>}
    </li>)}
  </ul>
}

export function ReelPublish({ item, start, onPosted }: { item: Review; start: boolean; onPosted: () => void }) {
  const { api, me, version, bump, toast } = useApp()
  const { navigate } = useRouter()
  const [open, setOpen] = useState(start)
  const [turn, setTurn] = useState(0)
  const ready = useAsync(() => api.publishReady(), [api, version], null as PublishLinks | null)
  const posts = useAsync(() => api.reelPosts(item.id), [api, item.id, version, turn], [] as ReelPost[])
  const last = lastPosts(posts.data), working = last.some(p => busyPost(p)), to = publishTo(item.kind, filesOf(item, item.version)), left = to.filter(s => !last.some(p => p.service === s && p.status !== '실패'))

  // 올리는 중이면 결과가 나올 때까지 10초마다 받아 온다 (창을 닫아도 서버가 이어서 올림)
  useEffect(() => {
    if (!working) return
    const t = setTimeout(() => { void api.refreshPosts(item.id).catch(() => {}).then(() => setTurn(n => n + 1)) }, 10_000)
    return () => clearTimeout(t)
  }, [api, item.id, working, posts.data])
  // 다 끝나면 목록의 '승인'도 '배포완료'로
  const finished = !working && item.status === '승인' && last.some(p => p.status === '올림')
  useEffect(() => { if (finished) { bump(); onPosted() } }, [finished]) // eslint-disable-line react-hooks/exhaustive-deps

  // 이 단추 없이 사람이 이미 올린 것에는 보이지 않는다
  if (item.status === '게시함' && !last.length) return null
  if (ready.data === null) return ready.error ? <p className="rv-sub" role="alert">{ready.error}</p> : null
  return (
    <div className="rp">
      {last.length > 0 && <PostList posts={last} />}
      {!ready.data.buffer && !(ready.data.youtube && to.includes('youtube')) ? (me.role === 'admin' ? <div><Button kind="primary" onClick={() => navigate('/review?m=video')}>채널 연결하러 가기</Button></div> : <p className="rv-sub">관리자가 채널을 연결하면 여기서 바로 올릴 수 있습니다.</p>)
        : left.length > 0 && !working && (open
          ? <Form item={item} left={left} onClose={() => setOpen(false)} onSent={() => { setOpen(false); toast('올리기 시작했습니다. 이 화면을 닫아도 계속됩니다.'); setTurn(n => n + 1); bump() }} />
          : <Button kind={last.length ? 'outline' : 'primary'} onClick={() => setOpen(true)}><Send size={15} /> {last.length ? '남은 채널에 배포하기' : '배포하기'}</Button>)}
    </div>
  )
}

function Form({ item, left, onClose, onSent }: { item: Review; left: Service[]; onClose: () => void; onSent: () => void }) {
  const { api, toast } = useApp()
  const channels = useAsync(() => api.publishChannels(), [api], null as Channel[] | null)
  const draft = useAsync(() => api.reelTitle(item.id, item.title), [api, item.id], null as string | null)
  const [caption, setCaption] = useState(item.caption)
  const [typed, setTitle] = useState<string | null>(null)
  const [off, setOff] = useState<Service[]>([])
  const [busy, setBusy] = useState(false)
  // 이미 승인된 것은 승인할 때 검토를 마쳤음
  const waits = item.status === '검수 대기', [legal, setLegal] = useState(false)
  // AI 가 얼굴을 다시 보지 않은 릴스는 사람이 영상을 보고 눌러야 올릴 수 있다
  const faces = useAsync(async () => (item.reel_job_id ? api.videoFaces(item.reel_job_id) : { open: false, plan: null }), [api, item.reel_job_id], null as { open: boolean; plan: VideoPlan | null } | null)
  const [seen, setSeen] = useState(false), notes = faces.data?.open ? filmNotes(faces.data.plan) : []
  const photos = item.kind === '피드' ? filesOf(item, item.version).length : 0
  const title = typed ?? draft.data ?? ''
  const of = (s: Service) => channels.data?.find(c => c.service === s)
  const usable = left.filter(s => of(s) && !of(s)!.problem), use = usable.filter(s => !off.includes(s))
  const problem = channels.data ? publishProblem(caption, title, use) : null
  const send = async () => {
    setBusy(true)
    try {
      if (faces.data?.open) await api.videoFacesOk(item.reel_job_id!)
      if (waits) { await api.legalOk(item.id, item.version); await api.decideReview(item.id, item.version, true, '') }
      await api.publishReel(item.id, item.version, { caption, title, services: use, later: Object.fromEntries(use.flatMap(s => (of(s)!.at ? [[s, of(s)!.at!]] : []))) })
      onSent()
    } catch (e) { toast(friendlyError(e)); setBusy(false) }
  }
  if (channels.error) return <div role="alert" className="rp-form"><p className="rp-bad">{channels.error}</p><div className="rp-btns"><Button kind="outline" size="sm" onClick={channels.reload}>다시 확인</Button></div></div>
  if (!channels.data) return <p className="rv-sub" role="status">연결된 채널을 확인하는 중</p>
  return (
    <div className="rp-form">
      <fieldset><legend>올릴 채널</legend>
        {left.map(s => {
          const c = of(s), bad = !c ? '연결되지 않았습니다.' : c.problem
          return <label key={s}><input type="checkbox" disabled={!!bad} checked={use.includes(s)} onChange={() => setOff(off.includes(s) ? off.filter(x => x !== s) : [...off, s])} /> <span><b>{SERVICE_NAME[s]}</b> <span className={bad ? 'rp-bad' : undefined}>{bad ?? c!.name}</span>{c?.fix && <a className="rv-link" href={c.fix} target="_blank" rel="noreferrer">켜는 화면 열기</a>}{!bad && c!.at && <span>오늘 올릴 수 있는 수를 다 써서 {slotText(c!.at)}에 공개됩니다.</span>}</span></label>
        })}
      </fieldset>
      <label className="rp-field"><span>게시 글</span><textarea className="input" rows={9} maxLength={5000} value={caption} onChange={e => setCaption(e.target.value)} /></label>
      {use.includes('youtube') && <label className="rp-field"><span>유튜브 제목</span><input className="input" maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></label>}
      {notes.length > 0 && <ul className="rp-note" aria-label="올리기 전에 볼 것">{notes.map(n => <li key={n}>{n}</li>)}</ul>}
      {!photos && faces.data && <LabNote plan={faces.data.plan} caption={caption} />}
      {faces.error && <p className="rp-bad" role="alert">{faces.error} <Button kind="outline" size="sm" onClick={faces.reload}>다시 확인</Button></p>}
      {faces.data?.open && <FacesCheck checked={seen} disabled={busy} onChange={setSeen} />}
      {waits && <LegalResult target={`review:${item.id}`} stamp={`${item.version}`} onReady={setLegal} />}
      {problem && <p className="rp-bad" role="status">{problem}</p>}
      <div className="rp-btns"><Button kind="outline" disabled={busy} onClick={onClose}>닫기</Button>
        <Button kind="primary" disabled={busy || !!problem || !faces.data || (faces.data.open && !seen) || (waits && !legal)} onClick={() => void send()}><Send size={15} /> {busy ? '보내는 중' : `${item.status === '검수 대기' ? '승인하고 ' : ''}${photos ? '인스타그램' : `${use.length || ''}개 채널`}에 올리기`}</Button></div>
      <ul className="rp-note">
        <li>누르면 바로 공개됩니다. 올린 뒤에는 각 채널에서 지워야 합니다.</li>
        {photos > 0 ? <li>{photos > 1 ? `사진 ${photos}장이 보이는 순서대로 한 게시물에 들어갑니다.` : '사진 한 장짜리 게시물로 올라갑니다.'} 음악은 넣지 않습니다.</li> : <>
          <li>{of('youtube')?.direct ? '커버는 제작실에서 고른 것이 쓰입니다.' : '커버는 영상의 첫 장면이 쓰입니다. 유튜브 쇼츠 커버는 유튜브가 정합니다.'}</li>
          <li>배경음악 없이 올라가고, 세 채널 모두 AI 목소리 표시가 붙습니다.</li>
        </>}
        {use.includes('youtube') && bodyFor('youtube', caption) !== bodyFor('instagram', caption) && <li>유튜브에는 해시태그가 앞의 3개만 들어갑니다.</li>}
      </ul>
    </div>
  )
}
