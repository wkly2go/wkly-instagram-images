// 편 하나의 홈페이지 글: SNS 완성본과 같은 창에서 함께 보고, '확인하고 배포' 한 번에 같이 나간다
//  (2027-01-01 대표 'Sns에 배포하는 콘텐츠는 모두 홈페이지에 더 디테일하게 작성해서 올라가야 … 모든 콘텐츠는 한곳에서 제작헌다')
//  글이 아직 없거나 고칠 것이 남았으면 SNS 만 나가고, 글은 채운 뒤 '준비된 N건'에 따로 나온다
import { useEffect, useMemo, useState } from 'react'
import { Send } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { todayKst } from '../../lib/interviews'
import { Link } from '../../lib/router'
import type { AutoSlot } from '../../lib/studio/autoWeekApi'
import { BOARD_NAME, preview } from '../../lib/studio/homePost'
import type { HomePack, HomeTarget } from '../../lib/studio/homeSend'
import { Button } from '../ui'
import './HomeDesk.css'
import './Story.css'

const sender = () => import('../../lib/studio/homeSend')
type Found = { target: HomeTarget; edit: string; sent: boolean; url: string; state: string; why: string[] }
/** 이 창에서 함께 나갈 글. busy 면 아직 모으는 중이라 배포를 누르지 못함 */
export type HomeWith = { pack: HomePack | null; busy: boolean }

export default function HomePart({ s, may, along, onPack, onDone }: { s: AutoSlot; may: boolean; /** SNS 를 지금 이 창에서 배포할 수 있음: 글은 그 단추로 함께 나감 */ along: boolean; onPack: (v: HomeWith) => void; onDone: () => void }) {
  const { api, toast } = useApp()
  const today = todayKst(), [step, setStep] = useState('')
  const { data: found, loading, error } = useAsync(async (): Promise<Found | null> => {
    if (s.line === 'trend') {
      const all = await api.listTrends(), t = all.find(x => !!s.studio_id && x.studio_id === s.studio_id) ?? all.find(x => x.publish_on === s.day)
      return t ? { target: { kind: 'trend', id: t.id }, edit: `/review?m=trend&trend=${t.id}`, sent: !!t.home_review_id, url: '', state: '', why: [] } : null
    }
    const d = (await api.listDrafts()).find(x => x.kind === 'post' && x.slot_id === s.id)
    return d ? { target: { kind: 'post', id: d.id }, edit: `/review?m=draft&d=${d.id}`, sent: !!d.home_review_id, url: d.url ?? '', state: d.status, why: d.status === '고칠 것' ? (d.checks.length ? d.checks : [d.error].filter((x): x is string => !!x)) : [] } : null
  }, [api, s.id, s.studio_id], null)
  const open = !!found && !found.sent && !found.url && !found.why.length && !['대기', '쓰는 중', '내림'].includes(found.state)
  const { data: pack, error: bad } = useAsync(async () => (open ? (await sender()).packHome(api, found!.target, today) : null), [api, open, found?.target.id], null as HomePack | null)
  const busy = loading || (open && !pack && !bad)
  useEffect(() => onPack({ pack: pack && !pack.block.length ? pack : null, busy }), [pack, busy, onPack])
  const urls = useMemo(() => (pack?.files ?? []).map(f => URL.createObjectURL(f)), [pack])
  useEffect(() => () => urls.forEach(u => URL.revokeObjectURL(u)), [urls])
  const alone = async () => {
    try { setStep('준비하는 중'); await (await sender()).sendHome(api, pack!, setStep); toast('홈페이지에 올릴 줄에 넣었습니다.'); onDone() } catch (e) { toast(friendlyError(e)); setStep('') }
  }
  const edit = found && <Link className="btn btn-outline btn-sm" to={found.edit}>{found.why.length || pack?.block.length ? '글 고치기' : '글 열기'}</Link>
  const why = found?.why.length ? found.why : pack?.block ?? []
  const say = error || bad || (busy ? '홈페이지 글을 모으는 중'
    : !found ? (s.line === 'trend' ? '아직 원고가 없습니다.' : s.day < '2027-01-01' ? '2027년 1월 1일부터의 편만 홈페이지 글을 저절로 씁니다.' : '아직 글이 없습니다. 콘텐츠가 만들어지면 15분 안에 자료의 문장으로 저절로 씁니다.')
    : found.url ? '홈페이지에 올라간 글입니다.' : found.sent ? '이미 배포로 보낸 글입니다.'
    : ['대기', '쓰는 중'].includes(found.state) ? '글을 쓰는 중입니다.'
    : why.length ? (along ? '채울 것이 남아 SNS만 먼저 나갑니다. 채우면 준비된 건에 다시 나옵니다.' : '채울 것이 남았습니다.')
    : along ? '아래 글이 SNS와 함께 홈페이지에 올라갑니다.' : '글을 보고 배포하면 홈페이지에 올라갑니다.')
  return (
    <section className="aw-home" aria-label="홈페이지 글">
      <header><h3>홈페이지 글</h3>{edit}{found?.url ? <a className="btn btn-outline btn-sm" href={found.url} target="_blank" rel="noreferrer">올린 글 보기</a> : found?.sent && <Link className="btn btn-outline btn-sm" to="/review?m=home">배포 상태</Link>}
        {may && !along && pack && !pack.block.length && ['승인', '올리는 중', '올림'].includes(s.status) && <Button kind="primary" size="sm" disabled={!!step} onClick={() => void alone()}><Send size={13} /> {step || '홈페이지 글 확인하고 배포'}</Button>}</header>
      <p className="rv-sub" role={error || bad ? 'alert' : 'status'}>{say}</p>
      {why.length > 0 && <ul className="aw-need">{why.map(x => <li key={x}>{x}</li>)}</ul>}
      {pack && !why.length && <div className="hd-check">
        {pack.warn.length > 0 && <><b>올리기 전에 볼 것</b><ul className="aw-need">{pack.warn.map(x => <li key={x}>{x}</li>)}</ul></>}
        {pack.rows.map(r => <article key={r.key} className="hd-post"><p className="hd-kind">{BOARD_NAME[r.board]} · {r.category}</p><h3>{r.title}</h3>
          {/* 글은 homePost.ts 가 모두 글자로 바꿔(esc) 만든 것이라 그대로 그려도 됨 */}
          <div className="hd-body" dangerouslySetInnerHTML={{ __html: preview(r.html, urls) }} /></article>)}
      </div>}
    </section>
  )
}
