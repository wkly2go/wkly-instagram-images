// 릴스의 멘트를 고치거나 배포하기 전에 보이는 '분석실에서 시험하는 규칙' (2027-01-02 대표 '분석에서 나온 자료들을 다음주에 반영하는 시스템'). 막지 않고 알리기만 함
import { useApp, useAsync } from '../../lib/app'
import type { Rule } from '../../lib/studio/labApi'
import { offLab, type LabRule } from '../../../supabase/functions/studio-lab/rules'
import './LabDesk.css'

export function LabNote({ plan, sec = null, caption }: { plan: unknown; sec?: number | null; caption: string }) {
  const { api, version } = useApp()
  const { data } = useAsync(() => api.labRules(), [api, version], [] as Rule[])
  const on = data.filter(r => r.status === '반영')
  if (!on.length) return null
  const open = String((plan as { blocks?: { say?: string }[] } | null)?.blocks?.[0]?.say ?? ''), off = offLab(on.filter((r): r is Rule & LabRule => !!r.lab), { open, caption, sec })
  return (
    <div className="lab-note">
      <b>분석실에서 시험하는 규칙</b>
      <ul>{on.map(r => <li key={r.id}><span>{r.title}</span>{off.includes(r.title) && <em>이 영상은 다름</em>}</li>)}</ul>
    </div>
  )
}
