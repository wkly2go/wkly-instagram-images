// 콘텐츠 제작실 › 배포 › 댓글 (2026-12-25 대표 '각종 플렛폼에 댓글은 자동으로 달수있게 만들어')
//  위: 자동 답글 켜기와 매체 상태. 아래: 직접 볼 것 · 답함 · 넘어감. 관리자가 켜기 전에는 답글이 저절로 나가지 않는다
import { useState } from 'react'
import { ExternalLink, Link2, RefreshCw } from 'lucide-react'
import { ask } from '../Ask'
import { Badge, Button, Empty, ViewTabs } from '../ui'
import { friendlyError } from '../../lib/api'
import { useAction, useApp, useAsync } from '../../lib/app'
import { COMMENT_FRESH_MS, commentTab, sortComments, type CommentDeskState, type CommentTab, type PostComment } from '../../lib/commentApi'
import { isReviewer, type Review, type ReviewRoles } from '../../lib/contentReview'
import { relativeLabel } from '../../lib/date'
import { connectYoutubeComments } from '../../lib/googleConnect'
import { RecentResults } from './RecentResults'
import './CommentDesk.css'

const NAME = { instagram: '인스타그램', youtube: '유튜브' }

export default function CommentDesk({ roles, reviews }: { roles: ReviewRoles; reviews: Review[] }) {
  const { api, me, version, bump, toast } = useApp()
  const { data: state, error } = useAsync(() => api.commentDesk(), [api, version], null as CommentDeskState | null)
  const { data: list, loading } = useAsync(() => api.listComments(), [api, version], [] as PostComment[])
  const [tab, setTab] = useState<CommentTab>('todo')
  const [media, setMedia] = useState<'' | PostComment['platform']>('')
  const [busy, setBusy] = useState('')
  const admin = me.role === 'admin', may = isReviewer(me, roles)
  const mine = media ? list.filter(c => c.platform === media) : list
  const shown = sortComments(mine.filter(c => commentTab(c.status) === tab))
  const run = async (name: string, work: () => Promise<string>) => {
    setBusy(name)
    try { toast(await work()) } catch (e) { toast(friendlyError(e)) } finally { setBusy(''); bump() }
  }
  const flip = async () => {
    if (!state) return
    if (!state.on && !(await ask('자동 답글을 켤까요? 최근 3일 안에 달린 댓글부터 오전 8시와 밤 10시 사이에 답글이 저절로 달립니다.'))) return
    await run('switch', async () => { await api.switchCommentReply(!state.on); return state.on ? '자동 답글을 껐습니다.' : '자동 답글을 켰습니다. 10분 안에 시작합니다.' })
  }
  if (error) return <p className="rv-sub" role="alert">{error}</p>
  if (!state) return <Empty>불러오는 중</Empty>
  const bad = (k: 'instagram' | 'youtube') => (state[k] && state.info?.[k] && !state.info[k]!.ok ? state.info[k]!.error : null)
  return (
    <div className="cd">
      <div className="cd-side">
      <section className="cd-top" aria-label="자동 답글">
        <div className="cd-state">
          <h2>자동 답글 {state.on ? '켜짐' : '꺼짐'}</h2>
          <p className="rv-sub">{state.on ? '10분마다 새 댓글을 보고 오전 8시와 밤 10시 사이에 답합니다. 문의나 불만은 답하지 않고 알려 드립니다.' : '10분마다 새 댓글을 읽고 답글을 준비만 합니다. 켜기 전에는 저절로 달리지 않습니다.'}</p>
          {state.info?.ai && <p className="cd-bad">{state.info.ai}</p>}
        </div>
        <div className="cd-btns">
          {may && <Button kind="outline" size="sm" disabled={!!busy} onClick={() => void run('check', async () => { await api.checkComments(); return '댓글을 확인했습니다.' })}><RefreshCw size={13} /> {busy === 'check' ? '확인하는 중' : '지금 확인'}</Button>}
          {admin && <Button kind={state.on ? 'outline' : 'primary'} size="sm" disabled={!!busy} onClick={() => void flip()}>{state.on ? '자동 답글 끄기' : '자동 답글 켜기'}</Button>}
        </div>
        <ul className="cd-media">
          <li><b>인스타그램</b><span className={bad('instagram') || !state.instagram ? 'cd-bad' : 'rv-sub'}>{state.instagram ? bad('instagram') ?? '연결됨' : '외부 연결에서 인스타그램을 연결해 주세요.'}</span></li>
          <li><b>유튜브</b><span className={bad('youtube') ? 'cd-bad' : 'rv-sub'}>{state.youtube ? bad('youtube') ?? '연결됨' : '연결 안 됨'}</span>
            {admin && (!state.youtube || bad('youtube')) && <Button kind="outline" size="sm" disabled={!!busy} onClick={() => void run('youtube', () => connectYoutubeComments(api))}><Link2 size={13} /> {busy === 'youtube' ? '여는 중' : state.youtube ? '다시 연결' : '연결'}</Button>}</li>
          <li><b>틱톡</b><span className="rv-sub">앱에서 직접 답해 주세요.</span> <a href="https://www.tiktok.com/@theweekly_magazine" target="_blank" rel="noreferrer"><ExternalLink size={13} aria-hidden="true" /> 틱톡 열기</a></li>
        </ul>
      </section>
      <div className="cd-more"><RecentResults kind="reel" reviews={reviews} /><RecentResults kind="feed" reviews={reviews} count={4} /></div>
      </div>
      <div className="cd-main">
      <div className="cd-pick">
        <ViewTabs label="댓글" active={tab} onPick={setTab} items={([['todo', '답할 것'], ['done', '답함'], ['hidden', '숨김'], ['skip', '넘어감']] as [CommentTab, string][]).map(([key, label]) => ({ key, label, count: mine.filter(c => commentTab(c.status) === key).length }))} />
        <select className="input" value={media} aria-label="매체" onChange={e => setMedia(e.target.value as typeof media)}><option value="">모든 매체</option><option value="instagram">인스타그램</option><option value="youtube">유튜브</option></select>
      </div>
      {shown.length ? <ul className="cd-list">{shown.map(c => <Item key={`${c.id}-${c.status}`} c={c} may={may} on={state.on} />)}</ul>
        : <Empty>{loading ? '불러오는 중' : tab === 'todo' ? '답할 댓글이 없습니다.' : tab === 'done' ? '답한 댓글이 없습니다.' : tab === 'hidden' ? '숨긴 댓글이 없습니다.' : '넘어간 댓글이 없습니다.'}</Empty>}
      </div>
    </div>
  )
}

function Item({ c, may, on }: { c: PostComment; may: boolean; on: boolean }) {
  const { api, profiles } = useApp()
  const { run, busy } = useAction()
  const [text, setText] = useState(c.reply)
  const sent = c.status === '답함', hidden = c.status === '숨김', wait = c.status === '보내는 중', old = Date.now() - Date.parse(c.commented_at) > COMMENT_FRESH_MS
  const why = c.error ?? (c.status === '답글 준비' ? (old ? '3일이 지나 저절로 달지 않습니다.' : on ? '곧 저절로 달립니다.' : '') : sent && c.reply ? '' : c.reason)
  const send = async () => {
    if (c.status === '확인 필요' || !text.trim()) return
    await run(() => api.sendComment(c.id, text), '답글을 달았습니다.')
  }
  const hide = async (on: boolean) => {
    if (on && !(await ask('이 댓글을 숨길까요? 다른 사람에게 보이지 않게 됩니다. 지우지 않으니 다시 보이게 할 수 있습니다.'))) return
    await run(() => api.hideComment(c.id, on), on ? '댓글을 숨겼습니다.' : '댓글을 다시 보이게 했습니다.')
  }
  return (
    <li className="cd-item">
      <div className="cd-head">
        <Badge tone={c.status === '사람 확인' || c.status === '숨김 권함' ? 'yellow' : c.status === '실패' || c.status === '확인 필요' ? 'red' : 'gray'}>{c.status === '사람 확인' ? '직접 확인' : c.status}</Badge>
        <span className="rv-sub"><span>{NAME[c.platform]}</span> · <span>{c.author}</span> · <span>{relativeLabel(c.commented_at)}</span></span>
        {c.post_url && <a href={c.post_url} target="_blank" rel="noreferrer"><ExternalLink size={13} aria-hidden="true" /> 게시물</a>}
      </div>
      <p className="rv-sub cd-post">{c.post_text.split('\n')[0].slice(0, 80)}</p>
      <p className="cd-body">{c.body}</p>
      {why && <p className={c.error ? 'cd-bad' : 'rv-sub'}>{why}</p>}
      {sent ? c.reply && <div className="cd-reply"><p>{c.reply}</p><span className="rv-sub">{c.sent_by ? profiles.find(p => p.id === c.sent_by)?.name ?? '팀원' : '자동'}{c.sent_at && ` · ${relativeLabel(c.sent_at)}`}</span></div>
        : hidden ? <div className="cd-btns"><span className="rv-sub">{profiles.find(p => p.id === c.hidden_by)?.name ?? '팀원'}{c.hidden_at && ` · ${relativeLabel(c.hidden_at)}`}</span>{may && <Button kind="outline" size="sm" disabled={busy} onClick={() => void hide(false)}>다시 보이기</Button>}</div>
        : may && !wait && <div className="cd-write">
          {c.status !== '확인 필요' && <textarea className="input" rows={2} maxLength={500} value={text} aria-label={`${c.author} 댓글에 답글`} placeholder="답글 쓰기" onChange={e => setText(e.target.value)} />}
          <div className="cd-btns">
            <Button kind="outline" size="sm" disabled={busy} onClick={() => void hide(true)}>숨기기</Button>
            {c.status !== '넘어감' && <Button kind="outline" size="sm" disabled={busy} onClick={() => void run(() => api.skipComment(c.id), '넘어갔습니다.')}>넘어가기</Button>}
            {c.status !== '확인 필요' && <Button kind="primary" size="sm" disabled={busy || !text.trim()} onClick={() => void send()}>답글 달기</Button>}
          </div>
        </div>}
    </li>
  )
}
