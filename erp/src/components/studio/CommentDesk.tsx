// 콘텐츠 제작실 › 배포 › 댓글 (2026-12-25 대표 '각종 플렛폼에 댓글은 자동으로 달수있게 만들어')
//  위: 댓글 전담 에이전트와 매체 상태. 아래: 챙길 것 · 답함 · 숨김 · 넘어감. 문의와 불만은 답글을 단 뒤 '챙길 것'에 남는다. 관리자가 켜기 전에는 답글이 저절로 나가지 않는다
import { useState } from 'react'
import { ExternalLink, Link2, RefreshCw } from 'lucide-react'
import { ask } from '../Ask'
import { Badge, Button, Empty, ViewTabs } from '../ui'
import { friendlyError } from '../../lib/api'
import { useAction, useApp, useAsync } from '../../lib/app'
import { COMMENT_FRESH_MS, commentTab, needsCare, sortComments, type CommentDeskState, type CommentTab, type PostComment } from '../../lib/commentApi'
import { isReviewer, type ReviewRoles } from '../../lib/contentReview'
import { relativeLabel } from '../../lib/date'
import { connectYoutubeComments } from '../../lib/googleConnect'
import { answeredBy } from '../../../supabase/functions/comment-reply/rules.ts'
import './CommentDesk.css'

const NAME = { instagram: '인스타그램', youtube: '유튜브' }

export default function CommentDesk({ roles }: { roles: ReviewRoles }) {
  const { api, me, version, bump, toast } = useApp()
  const { data: state, error } = useAsync(() => api.commentDesk(), [api, version], null as CommentDeskState | null)
  const { data: list, loading } = useAsync(() => api.listComments(), [api, version], [] as PostComment[])
  const [tab, setTab] = useState<CommentTab>('todo')
  const [media, setMedia] = useState<'' | PostComment['platform']>('')
  const [busy, setBusy] = useState('')
  const admin = me.role === 'admin', may = isReviewer(me, roles)
  const mine = media ? list.filter(c => c.platform === media) : list
  const shown = sortComments(mine.filter(c => commentTab(c) === tab))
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
      <section className="cd-top" aria-label="댓글 전담 에이전트">
        <div className="cd-state">
          <h2>댓글 전담 에이전트 {state.on ? '켜짐' : '꺼짐'}</h2>
          <p className="rv-sub">{state.on ? '10분마다 새 댓글을 읽고 오전 8시와 밤 10시 사이에 모두 답합니다. 우리 자료로 먼저 답하고 모르는 것만 AI가 기사를 찾아 출처와 함께 답합니다. 문의와 불만은 안내하는 답글을 단 뒤 챙길 것에 남깁니다. 욕설과 광고에는 답하지 않습니다.' : '10분마다 새 댓글을 읽고 답글을 준비만 합니다. 켜기 전에는 저절로 달리지 않습니다.'}</p>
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
      <div className="cd-pick">
        <ViewTabs label="댓글" active={tab} onPick={setTab} items={([['todo', '챙길 것'], ['done', '답함'], ['hidden', '숨김'], ['skip', '넘어감']] as [CommentTab, string][]).map(([key, label]) => ({ key, label, count: mine.filter(c => commentTab(c) === key).length }))} />
        <select className="input" value={media} aria-label="매체" onChange={e => setMedia(e.target.value as typeof media)}><option value="">모든 매체</option><option value="instagram">인스타그램</option><option value="youtube">유튜브</option></select>
      </div>
      {shown.length ? <ul className="cd-list">{shown.map(c => <Item key={`${c.id}-${c.status}`} c={c} may={may} on={state.on} />)}</ul>
        : <Empty>{loading ? '불러오는 중' : tab === 'todo' ? '챙길 댓글이 없습니다.' : tab === 'done' ? '답한 댓글이 없습니다.' : tab === 'hidden' ? '숨긴 댓글이 없습니다.' : '넘어간 댓글이 없습니다.'}</Empty>}
    </div>
  )
}

function Item({ c, may, on }: { c: PostComment; may: boolean; on: boolean }) {
  const { api, profiles } = useApp()
  const { run, busy } = useAction()
  const [text, setText] = useState(c.reply)
  const sent = c.status === '답함', care = needsCare(c), hidden = c.status === '숨김', wait = c.status === '보내는 중', old = Date.now() - Date.parse(c.commented_at) > COMMENT_FRESH_MS
  const why = c.error ?? (c.status === '답글 준비' ? (old ? '2주가 지나 저절로 달지 않습니다.' : on ? '곧 저절로 달립니다.' : '') : sent && c.reply ? '' : c.reason)
  const send = async () => {
    if (c.status === '확인 필요' || !text.trim()) return
    await run(() => api.sendComment(c.id, text), '답글을 달았습니다.')
  }
  const hide = async (on: boolean) => {
    if (on && !(await ask('이 댓글을 숨길까요? 다른 사람에게 보이지 않게 됩니다. 지우지 않으니 다시 보이게 할 수 있습니다.'))) return
    await run(() => api.hideComment(c.id, on), on ? '댓글을 숨겼습니다.' : '댓글을 다시 보이게 했습니다.')
  }
  const who = (id: string | null, none: string) => profiles.find(p => p.id === id)?.name ?? none
  const title = c.post_text.split('\n')[0].slice(0, 80) || '게시물 보기'
  const open = may && !sent && !hidden && !wait, writes = open && c.status !== '확인 필요'
  return (
    <li className="cd-item">
      <div className="cd-head">
        <Badge tone={c.status === '사람 확인' || c.status === '숨김 권함' ? 'yellow' : c.status === '실패' || c.status === '확인 필요' ? 'red' : 'gray'}>{c.status === '사람 확인' ? '직접 확인' : c.status}</Badge>
        <span className="rv-sub"><span>{NAME[c.platform]}</span> · <span>{relativeLabel(c.commented_at)}</span></span>
        {care && <Badge tone="yellow">챙길 것</Badge>}
        {care && may && <div className="cd-btns"><Button kind="outline" size="sm" disabled={busy} onClick={() => void run(() => api.caredComment(c.id), '확인했다고 적었습니다.')}>확인했음</Button></div>}
        {(open || (hidden && may)) && <div className="cd-btns">
          {hidden ? <Button kind="outline" size="sm" disabled={busy} onClick={() => void hide(false)}>다시 보이기</Button> : <>
            <Button kind="outline" size="sm" disabled={busy} onClick={() => void hide(true)}>숨기기</Button>
            {c.status !== '넘어감' && <Button kind="outline" size="sm" disabled={busy} onClick={() => void run(() => api.skipComment(c.id), '넘어갔습니다.')}>넘어가기</Button>}
          </>}
        </div>}
      </div>
      {c.post_url ? <a className="cd-post" href={c.post_url} target="_blank" rel="noreferrer">{title} <ExternalLink size={13} aria-hidden="true" /></a> : <p className="cd-post">{title}</p>}
      <div className="cd-q"><b>댓글 · {c.author || '이름 없음'}</b><p>{c.body}</p></div>
      {care && <p className="rv-sub">{c.care}</p>}
      {why && <p className={c.error ? 'cd-bad' : 'rv-sub'}>{why}</p>}
      {hidden && <p className="rv-sub">{who(c.hidden_by, '팀원')}{c.hidden_at && ` · ${relativeLabel(c.hidden_at)}`}</p>}
      {(writes || (!hidden && c.reply)) && <div className="cd-a">
        <b>더위클리 답글{c.reply && <span className="rv-sub"> · {c.sent_by ? who(c.sent_by, '팀원') : answeredBy(c)}{sent && c.sent_at && ` · ${relativeLabel(c.sent_at)}`}</span>}</b>
        {writes ? <div className="cd-write">
          <textarea className="input" rows={Math.min(5, Math.max(1, text.split('\n').reduce((n, l) => n + Math.max(1, Math.ceil(l.length / 26)), 0)))} maxLength={500} value={text} aria-label={`${c.author} 댓글에 답글`} placeholder="답글 쓰기" onChange={e => setText(e.target.value)} />
          <Button kind="primary" size="sm" disabled={busy || !text.trim()} onClick={() => void send()}>답글 달기</Button>
        </div> : <p>{c.reply}</p>}
      </div>}
    </li>
  )
}
