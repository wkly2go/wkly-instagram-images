// 관리 화면의 '실사용 확인' 한 줄 요약 — 남은 수 · 안 된 것 · 목록 열기 (2026-12-20)
import { useApp, useAsync } from '../lib/app'
import { Link } from '../lib/router'
import { checkCounts, splitFirst, type UsageCheck } from '../lib/usageChecks'
import { SectionHead } from './ui'
import './AdminConsole.css'

export function UsageChecksCard() {
  const { api, version } = useApp()
  const list = useAsync(() => api.listUsageChecks().catch(() => [] as UsageCheck[]), [api, version], [] as UsageCheck[]).data
  if (!list.length) return null
  const n = checkCounts(list)
  const first = checkCounts(splitFirst(list).first)
  const fails = list.filter(c => c.status === '안 됨')
  return (
    <section className="card ucc" id="usage-checks" data-no-fold>
      <SectionHead title="실사용 확인" count={`${first.left ? `먼저 확인할 것 ${first.left}건 · ` : ''}남은 ${n.left}건 · 됨 ${n.ok}건 · 안 됨 ${n.fail}건`} right={<Link className="btn btn-sm" to="/checks">확인 목록 열기</Link>} />
      <p className="acon-note">실제 휴대폰 · 회사 계정 · 바깥 프로그램으로 해 봐야 아는 확인을 모았습니다. 한 건에 2분 안팎 — 직접 해 보거나 팀원에게 맡기면 그 사람 할 일로 들어갑니다.</p>
      {fails.length > 0 && (
        <ul className="ucc-fails">
          {fails.map(c => (
            <li key={c.id}>
              <Link to={`/checks?id=${c.id}`}>{c.title}</Link>
              <span>{c.note}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
