// 제작소 '사용법' 창 — 누를 때만 불러옴. 글은 lib/studio/guide.ts 한 곳 (2026-12-27 대표 '내일 바로 직원들 교육과 사용 할 수 있도록 쉽게 만들어')
import { useState } from 'react'
import { Link } from '../../lib/router'
import { GUIDE_DONT, GUIDE_HERE, GUIDE_ROLES, GUIDE_STATES } from '../../lib/studio/guide'
import { MAKE_NAV, type MakeKind } from '../../lib/studio/makeTabs'
import { Badge, Modal, ViewTabs } from '../ui'
import './StudioGuide.css'

export default function StudioGuide({ kind, onClose }: { kind: MakeKind; onClose: () => void }) {
  const [who, setWho] = useState(GUIDE_ROLES[0].key)
  const role = GUIDE_ROLES.find(r => r.key === who) ?? GUIDE_ROLES[0]
  const here = GUIDE_HERE[kind], name = MAKE_NAV.flatMap(g => g.items).find(i => i.key === kind)?.label
  return <Modal title="제작소 사용법" wide over onClose={onClose}>
    <div className="sg">
      {here && <p className="sg-here"><b>지금 화면: {name}</b><span>{here}</span></p>}
      <section><h3>내가 할 일</h3>
        <ViewTabs label="하는 일 고르기" active={role.key} onPick={k => setWho(k ?? GUIDE_ROLES[0].key)} items={GUIDE_ROLES.map(r => ({ key: r.key, label: r.name }))} />
        <ol>{role.steps.map(s => <li key={s}>{s}</li>)}</ol>
        <Link className="btn btn-primary btn-sm" to={role.to} onNavigate={onClose}>{role.go}</Link>
      </section>
      <div className="sg-two">
        <section><h3>카드에 보이는 말</h3><dl>{GUIDE_STATES.map(([k, v]) => <div key={k}><dt><Badge>{k}</Badge></dt><dd>{v}</dd></div>)}</dl></section>
        <section><h3>하지 말 것</h3><ul>{GUIDE_DONT.map(d => <li key={d}>{d}</li>)}</ul></section>
      </div>
    </div>
  </Modal>
}
