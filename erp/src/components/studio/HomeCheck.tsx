// 홈페이지에 올라갈 모양 그대로 보고 한 번에 배포 (홈페이지 배포 상태, 원고 화면과 제작 첫 화면의 이어 보기가 같이 씀)
import { useEffect, useMemo, useState } from 'react'
import { ChevronRight, Send } from 'lucide-react'
import { friendlyError } from '../../lib/api'
import { useApp, useAsync } from '../../lib/app'
import { Link } from '../../lib/router'
import { BOARD_NAME, preview } from '../../lib/studio/homePost'
import type { HomePack } from '../../lib/studio/homeSend'
import type { HomeTodo } from '../../lib/studio/readyLine'
import { homeText } from '../../lib/studio/legalRules'
import { Button, Empty, Modal } from '../ui'
import { LEGAL_EMPTY, LegalCheck } from './LegalCheck'
import './HomeDesk.css'
import './Story.css'

const sender = () => import('../../lib/studio/homeSend')
const at = (iso: string) => new Date(iso).toLocaleString('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false })

/** 올라갈 모양 그대로 보고 한 번에 배포 */
export function HomeCheck({ todo, today, may, place = '', onSkip = null, onClose, onDone }: { todo: HomeTodo; today: string; may: boolean; /** 한 줄로 이어 볼 때 '2 / 5' */ place?: string; onSkip?: (() => void) | null; onClose: () => void; onDone: () => void }) {
  const { api, toast } = useApp()
  const { data: pack, error } = useAsync(async () => (await sender()).packHome(api, todo.target, today), [api, todo.key], null as HomePack | null)
  const [step, setStep] = useState(''), [legal, setLegal] = useState(LEGAL_EMPTY)
  const urls = useMemo(() => (pack?.files ?? []).map(f => URL.createObjectURL(f)), [pack])
  useEffect(() => () => urls.forEach(u => URL.revokeObjectURL(u)), [urls])
  const item = todo.target.kind === 'item'
  const send = async () => {
    if (!pack) return
    try {
      setStep('준비하는 중')
      const n = await (await sender()).sendHome(api, pack, setStep, legal.answers)
      toast(pack.at ? `${at(pack.at)}${item ? '부터 차례로' : '에'} 홈페이지에 올라갑니다.` : n > 1 ? `글 ${n}개를 차례로 홈페이지에 올립니다.` : '홈페이지에 올릴 줄에 넣었습니다.')
      onDone()
    } catch (e) { toast(friendlyError(e)); setStep('') }
  }
  return (
    <Modal wide title={`${todo.kind} · ${todo.title}`} onClose={onClose} actions={<>
      <Link className="btn btn-outline" to={todo.edit}>고치기</Link>
      {onSkip && <Button kind="outline" disabled={!!step} onClick={onSkip}>다음 {place} <ChevronRight size={14} /></Button>}
      {may && <Button kind="primary" disabled={!pack || !!step || pack.block.length > 0 || !legal.ready} onClick={() => void send()}><Send size={15} /> {step || (pack?.at ? `확인하고 ${at(pack.at)} 배포` : '확인하고 배포')}</Button>}
    </>}>
      <div className="hd-check">
        {error ? <p className="rv-sub" role="alert">{error}</p> : !pack ? <Empty>글과 사진을 모으는 중</Empty> : <>
          {pack.block.length > 0 && <><b>먼저 채울 것</b><ul className="aw-need">{pack.block.map(x => <li key={x}>{x}</li>)}</ul></>}
          {pack.warn.length > 0 && <><b>올리기 전에 볼 것</b><ul className="aw-need">{pack.warn.map(x => <li key={x}>{x}</li>)}</ul></>}
          {!pack.block.length && pack.rows.map((r, i) => <article key={r.key} className="hd-post"><p className="hd-kind">{BOARD_NAME[r.board]} · {r.category}</p><h3>{r.title}</h3>
            {/* 글은 homePost.ts 가 모두 글자로 바꿔(esc) 만든 것이라 그대로 그려도 됨 */}
            <div className="hd-body" dangerouslySetInnerHTML={{ __html: preview(r.html, item ? urls.slice(i, i + 1) : urls) }} /></article>)}
          {may && !pack.block.length && <LegalCheck kinds={['홈페이지']} later={todo.target.kind === 'home'} text={homeText(pack)} seen={todo.key} onChange={setLegal} />}
        </>}
      </div>
    </Modal>
  )
}
