// 게시 직후 우리 계정으로 다는 첫 댓글(해시태그)을 본문과 함께 확인하고 고치는 칸 (2026-12-30)
import { useState } from 'react'
import { Button } from '../ui'
import { friendlyError as friendly } from '../../lib/api'
import { useApp } from '../../lib/app'
import { FIRST_COMMENT_MAX, sameTags, type FirstComment as Row, type Review } from '../../lib/contentReview'

const SAY: Record<Row['status'], string> = {
  '대기': '인스타그램에 올라간 직후 우리 계정으로 한 번 답니다.', '다는 중': '지금 다는 중입니다.', '달림': '인스타그램에 달렸습니다.',
  '실패': '달리지 않았습니다. 고쳐서 저장하면 다시 답니다.', '확인 필요': '달렸는지 알 수 없습니다. 인스타그램에서 확인해 주세요.',
}
/** 인스타그램 도움말의 해시태그 제한은 본문과 댓글을 합친 수라, 달리지 않을 수 있음을 함께 알림 */
export const TAG_HINT = '인스타그램 제한으로 달리지 않으면 여기에 표시됩니다.'
/** '#'만 줄 끝에 남지 않게 태그와 붙여 보임. 쓰는 동안에는 원래 글 그대로(한글 조합이 끊기지 않게) */
const joined = (s: string) => s.replace(/#(?=[^\s\u2060])/g, '#\u2060')
export function CommentField({ value, caption, onChange, disabled, bare }: { value: string; caption: string; onChange: (v: string) => void; disabled?: boolean; bare?: boolean }) {
  const same = sameTags(caption, value), [typing, setTyping] = useState(false)
  return <label className="rp-field">{!bare && <span>첫 댓글(해시태그)</span>}<textarea className="input" rows={3} aria-label="첫 댓글(해시태그)" maxLength={FIRST_COMMENT_MAX} value={typing ? value : joined(value)} disabled={disabled}
    onFocus={() => setTyping(true)} onBlur={() => setTyping(false)} onChange={e => onChange(e.target.value.replace(/\u2060/g, ''))} />
    {same.length > 0 && <small className="rp-bad" role="status">본문에 이미 있는 태그: {same.join(' ')}</small>}</label>
}
export function FirstComment({ item, reviewer }: { item: Review; reviewer: boolean }) {
  const { api, bump, toast } = useApp(), c = item.comment, [text, setText] = useState(c?.body ?? ''), [busy, setBusy] = useState(false)
  const open = item.status === '검수 대기' || item.status === '수정 요청' || (reviewer && (item.status === '승인' || c?.status === '실패' || c?.status === '확인 필요' || c?.status === '대기'))
  const edit = open && item.status !== '내림' && c?.status !== '다는 중' && c?.status !== '달림'
  if (!edit && !c) return null
  const save = async () => {
    setBusy(true)
    try { await api.saveFirstComment(item.id, text.trim()); toast(text.trim() ? '첫 댓글을 저장했습니다.' : '첫 댓글을 비웠습니다.'); bump() } catch (e) { toast(friendly(e)) }
    setBusy(false)
  }
  return <section>
    <h3>첫 댓글(해시태그)</h3>
    {edit ? <><CommentField bare value={text} caption={item.caption} onChange={setText} disabled={busy} />
      <p className="rv-sub">{c ? SAY[c.status] : SAY['대기']} {c?.error ?? TAG_HINT}</p>
      <span className="rv-more"><Button kind="outline" size="sm" disabled={busy || text.trim() === (c?.body ?? '') && c?.status !== '실패'} onClick={() => void save()}>댓글 저장</Button></span></>
      : <><p className="rv-cap">{joined(c!.body)}</p><p className="rv-sub">{SAY[c!.status]} {c!.error}</p></>}
  </section>
}
