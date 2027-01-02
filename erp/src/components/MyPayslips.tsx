import { useCallback, useEffect, useState } from 'react'
import { api } from '../lib/app'
import { slipText, type MyPayslip } from '../lib/hrDesk'
import { useRouter, withQuery } from '../lib/router'
import { PayslipView } from './PayslipView'
import { Button, Modal, SectionHead } from './ui'
import './HrDesk.css'

/** 내가 받은 급여명세서 (본인만). 받은 것이 없으면 아무것도 보이지 않음 */
export default function MyPayslips() {
  const { query, path, navigate } = useRouter()
  const asked = query.get('payslip')
  // 인턴 화면(앱 묶음 밖)에서도 쓰므로 직접 받음. 못 받으면 칸을 보이지 않음
  const [data, setData] = useState<MyPayslip[]>([])
  const reload = useCallback(() => api.hrDesk().then(h => h.mySlips()).then(setData).catch(() => undefined), [])
  useEffect(() => { void reload() }, [reload, asked])
  const [all, setAll] = useState(false)
  const open = data.find(s => s.id === asked)
  const unseen = open && !open.seen ? open.id : null
  useEffect(() => { if (unseen) void api.hrDesk().then(h => h.seenSlip(unseen)).then(reload).catch(() => undefined) }, [unseen]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!data.length) return null
  const go = (id: string | null) => navigate(withQuery(path, query, { payslip: id }))
  return (
    <>
    <section className="hrd-card">
      <SectionHead title="내 급여명세서" right={<span className="t-cap">본인만 볼 수 있습니다</span>} />
      <div className="my-slips">{(all ? data : data.slice(0, 6)).map(s => <Button key={s.id} kind={s.seen ? 'outline' : 'blue'} size="sm" onClick={() => go(s.id)}>{s.month.slice(0, 4)}년 {Number(s.month.slice(5))}월{s.seen ? '' : ' · 새로 옴'}</Button>)}
        {data.length > 6 && !all && <Button kind="ghost" size="sm" onClick={() => setAll(true)}>모두 보기</Button>}</div>
    </section>
      {open && (
        <Modal title={`${open.month.slice(0, 4)}년 ${Number(open.month.slice(5))}월 급여명세서`} onClose={() => go(null)} wide
          actions={<Button kind="outline" onClick={() => void import('../lib/printDoc').then(p => p.printText(`${open.month.slice(0, 4)}년 ${Number(open.month.slice(5))}월 급여명세서`, slipText(open), open.company))}>인쇄 · PDF</Button>}>
          {open.again && <p className="hrd-sub">고쳐서 다시 보낸 명세서입니다.</p>}
          <PayslipView s={open} />
        </Modal>)}
    </>
  )
}
