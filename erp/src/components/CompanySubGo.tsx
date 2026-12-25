// 구독 한 줄의 '계정 열기' · '해지하기' (2026-12-25 대표 '계정으로 바로 연결되는 링크를 만들고 바로 계정 취소할 수 있게')
//  해지는 그 회사 화면에서 사람이 누른다(대신 눌러 줄 길이 없고, 비밀번호는 저장하지 않음). 여기서는 바로 그 화면을 열고 결과를 적는다
import { useState } from 'react'
import { ExternalLink } from 'lucide-react'
import { useApp } from '../lib/app'
import { todayKey } from '../lib/date'
import type { CompanySub } from '../lib/companyApi'
import { isAccountOnly, isBought } from '../lib/companyRules'
import { accountUrl, cancelGuide } from '../lib/subLinks'
import { Modal } from './ui'

const out = { target: '_blank', rel: 'noopener noreferrer' } as const

export function SubGo({ sub, onCancel }: { sub: CompanySub; onCancel: (s: CompanySub) => void }) {
  const url = accountUrl(sub)
  return (
    <div className="sub-go" onClick={e => e.stopPropagation()}>
      {url && <a className="btn btn-sm" href={url} {...out} aria-label={`${sub.name} 계정 열기`} title={url}>계정 열기</a>}
      {sub.active && !isAccountOnly(sub) && !isBought(sub) && (
        <button type="button" className="btn btn-sm" aria-label={`${sub.name} 해지하기`} onClick={() => onCancel(sub)}>{sub.ends_on ? '해지 예정' : '해지하기'}</button>
      )}
    </div>
  )
}

export function SubCancel({ sub, onClose }: { sub: CompanySub; onClose: () => void }) {
  const { api, bump, toast } = useApp()
  const guide = cancelGuide(sub)
  const url = guide?.open ?? accountUrl(sub)
  const [end, setEnd] = useState(sub.ends_on ?? sub.renew_on ?? todayKey())
  const [busy, setBusy] = useState(false)
  const save = async (endsOn: string | null) => {
    setBusy(true)
    try {
      await api.endCompanySub(sub.id, endsOn)
      toast(endsOn ? '해지로 적었습니다.' : '해지 표시를 되돌렸습니다. 다음 결제일을 확인해 주세요.'); bump(); onClose()
    } catch (e) { toast(e instanceof Error ? e.message : '저장하지 못했습니다.') } finally { setBusy(false) }
  }
  const copy = async () => {
    try { await navigator.clipboard.writeText(sub.account); toast('계정을 복사했습니다.') } catch { toast('복사하지 못했습니다.') }
  }
  return (
    <Modal title={`${sub.name} 해지`} onClose={onClose}>
      <div className="sub-cancel">
        {guide?.danger && <p className="danger">{guide.danger}</p>}
        <div className="who">
          {sub.account ? <><span>로그인할 계정 <b>{sub.account}</b></span><button type="button" className="btn btn-sm" onClick={() => void copy()}>복사</button></>
            : <span>로그인할 계정이 아직 적혀 있지 않습니다.</span>}
        </div>
        {guide?.steps ? <p><b>누르는 순서</b><br />{guide.steps}</p>
          : <p>{url ? '이 프로그램은 해지 화면의 주소를 확인하지 못해 계정 화면을 엽니다.' : '계정 주소가 아직 없습니다. 구독 줄을 눌러 주소를 적어 주세요.'}</p>}
        {guide?.after && <p>{guide.after}</p>}
        {url && <div><a className="btn btn-blue" href={url} {...out}><ExternalLink size={14} /> {guide ? '해지 화면 열기' : '계정 화면 열기'}</a></div>}
        <div className="done">
          <label className="field"><span>해지를 마쳤으면 쓸 수 있는 마지막 날</span><input className="input" type="date" value={end} onChange={e => setEnd(e.target.value)} /></label>
          <button type="button" className="btn" disabled={busy || !end} onClick={() => void save(end)}>{busy ? '저장 중' : '해지했습니다'}</button>
          {sub.ends_on && <button type="button" className="btn" disabled={busy} onClick={() => void save(null)}>해지 표시 되돌리기</button>}
        </div>
        <p>실제 해지는 그 회사 화면에서 끝납니다. '해지했습니다'는 이 목록의 합계와 결제 알림을 맞추는 단추입니다.</p>
      </div>
    </Modal>
  )
}
