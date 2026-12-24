// 검수함 › 릴스 › '배포하기' (2026-12-24 대표 '이트라넷에 배포하기 버튼도 만들어') — 채널 · 글을 한 번 보고 누르면 세 채널에 올라간다
// 검수자에게만 보이고 서버(reel-publish)도 다시 확인한다. 자동 게시는 붙이지 말 것(하루 한도를 넘은 채널만 여기서 보여 준 날짜로 예약). 체험 모드는 아무 데도 올리지 않음
import { useEffect, useState } from 'react'
import { ExternalLink, KeyRound, Send } from 'lucide-react'
import { ask } from '../Ask'
import { Button } from '../ui'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import type { Review } from '../../lib/contentReview'
import { bodyFor, busyPost, lastPosts, publishProblem, slotText, SERVICE_NAME, SERVICES, type Channel, type ReelPost, type Service } from '../../lib/reelPublish'

const STATE: Record<ReelPost['status'], string> = { 준비: '영상을 옮기는 중', '올리는 중': '올리는 중', 예약: '예약', 올림: '올림', 실패: '올리지 못함', '확인 필요': '확인 필요' }

export function ReelPublish({ item, start, onPosted }: { item: Review; start: boolean; onPosted: () => void }) {
  const { api, me, version, bump, toast } = useApp()
  const [open, setOpen] = useState(start)
  const [turn, setTurn] = useState(0)
  const ready = useAsync(() => api.publishReady(), [api, version], null as boolean | null)
  const posts = useAsync(() => api.reelPosts(item.id), [api, item.id, version, turn], [] as ReelPost[])
  const last = lastPosts(posts.data), working = last.some(p => busyPost(p)), left = SERVICES.filter(s => !last.some(p => p.service === s && p.status !== '실패'))

  // 올리는 중이면 결과가 나올 때까지 10초마다 받아 온다 (창을 닫아도 서버가 이어서 올림)
  useEffect(() => {
    if (!working) return
    const t = setTimeout(() => { void api.refreshPosts(item.id).catch(() => {}).then(() => setTurn(n => n + 1)) }, 10_000)
    return () => clearTimeout(t)
  }, [api, item.id, working, posts.data])
  // 다 끝나면 목록의 '승인'도 '게시함'으로
  const finished = !working && item.status === '승인' && last.some(p => p.status === '올림')
  useEffect(() => { if (finished) { bump(); onPosted() } }, [finished]) // eslint-disable-line react-hooks/exhaustive-deps

  // 이 단추 없이 사람이 이미 올린 것에는 보이지 않는다
  if (item.status === '게시함' && !last.length) return null
  if (ready.data === null) return ready.error ? <p className="rv-sub" role="alert">{ready.error}</p> : null
  return (
    <div className="rp">
      {last.length > 0 && <ul className="rp-state" aria-live="polite">
        {last.map(p => <li key={p.id} className={p.status === '실패' || p.status === '확인 필요' ? 'bad' : undefined}>
          <span><b>{SERVICE_NAME[p.service]}</b> <span>{p.account}</span></span>
          {p.url ? <a className="rv-link" href={p.url} target="_blank" rel="noreferrer"><ExternalLink size={13} /> 게시물 열기</a> : <span className="rp-now">{p.status === '예약' && p.due_at ? `${slotText(p.due_at)} 공개 예약` : STATE[p.status]}</span>}
          {p.error && <p>{p.error}</p>}
        </li>)}
      </ul>}
      {!ready.data ? (me.role === 'admin' ? <KeyForm /> : <p className="rv-sub">관리자가 채널 열쇠를 등록하면 여기서 바로 올릴 수 있습니다.</p>)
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
  const title = typed ?? draft.data ?? ''
  const of = (s: Service) => channels.data?.find(c => c.service === s)
  const usable = left.filter(s => of(s) && !of(s)!.problem), use = usable.filter(s => !off.includes(s))
  const problem = channels.data ? publishProblem(caption, title, use) : null
  const send = async () => {
    const wait = use.filter(s => of(s)!.at)
    const names = use.map(s => SERVICE_NAME[s]).join(', ')
    if (!(await ask(`'${item.title}'을 ${names}에 올릴까요? ${wait.length ? `${wait.map(s => `${SERVICE_NAME[s]}는 ${slotText(of(s)!.at!)}에`).join(', ')} 공개되고, ${use.length > wait.length ? '나머지는 ' : ''}` : ''}${use.length > wait.length ? '바로 공개됩니다. ' : '그 전에는 Buffer에서 취소할 수 있습니다. '}올린 뒤에는 각 채널에서 직접 지워야 합니다.`))) return
    setBusy(true)
    try {
      if (item.status === '검수 대기') await api.decideReview(item.id, item.version, true, '')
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
          return <label key={s}><input type="checkbox" disabled={!!bad} checked={use.includes(s)} onChange={() => setOff(off.includes(s) ? off.filter(x => x !== s) : [...off, s])} /> <span><b>{SERVICE_NAME[s]}</b> <span className={bad ? 'rp-bad' : undefined}>{bad ?? c!.name}</span>{!bad && c!.at && <span>오늘 올릴 수 있는 수를 다 써서 {slotText(c!.at)}에 공개됩니다.</span>}</span></label>
        })}
      </fieldset>
      <label className="rp-field"><span>게시 글</span><textarea className="input" rows={11} maxLength={5000} value={caption} onChange={e => setCaption(e.target.value)} /></label>
      {use.includes('youtube') && <label className="rp-field"><span>유튜브 제목</span><input className="input" maxLength={100} value={title} onChange={e => setTitle(e.target.value)} /></label>}
      <ul className="rp-note">
        <li>커버는 영상의 첫 장면이 쓰입니다. 유튜브 쇼츠 커버는 유튜브가 정합니다.</li>
        <li>배경음악 없이 올라가고, 세 채널 모두 AI 목소리 표시가 붙습니다.</li>
        {use.includes('youtube') && bodyFor('youtube', caption) !== bodyFor('instagram', caption) && <li>유튜브에는 해시태그가 앞의 3개만 들어갑니다.</li>}
      </ul>
      {problem && <p className="rp-bad" role="status">{problem}</p>}
      <div className="rp-btns"><Button kind="outline" disabled={busy} onClick={onClose}>닫기</Button>
        <Button kind="primary" disabled={busy || !!problem} onClick={() => void send()}><Send size={15} /> {busy ? '보내는 중' : `${item.status === '검수 대기' ? '승인하고 ' : ''}${use.length || ''}개 채널에 올리기`}</Button></div>
    </div>
  )
}

/** 처음 한 번: 열쇠는 금고에만 저장되고 화면에 다시 나오지 않는다 */
function KeyForm() {
  const { api, bump, toast } = useApp()
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try { await api.savePublishKey(value.trim()); setValue(''); toast('채널 열쇠를 등록했습니다.'); bump() } catch (e) { toast(friendlyError(e)) } finally { setBusy(false) }
  }
  return (
    <form className="rp-form" autoComplete="off" onSubmit={e => { e.preventDefault(); void save() }}>
      <b><KeyRound size={14} /> 처음 한 번만 채널 열쇠를 등록해 주세요</b>
      <ol className="rp-note">
        <li><a href="https://publish.buffer.com/settings/api" target="_blank" rel="noreferrer">Buffer 설정의 API 화면</a>을 열고 새 열쇠를 만듭니다.</li>
        <li>권한은 posts, account, assets의 read와 write를 모두 켭니다.</li>
        <li>만든 열쇠를 아래에 붙여 넣고 등록을 누릅니다.</li>
      </ol>
      <div className="rv-post"><input className="input" type="password" autoComplete="new-password" value={value} aria-label="채널 열쇠" placeholder="열쇠 붙여 넣기" onChange={e => setValue(e.target.value)} />
        <Button kind="primary" type="submit" disabled={busy || value.trim().length < 20}>등록</Button></div>
    </form>
  )
}
