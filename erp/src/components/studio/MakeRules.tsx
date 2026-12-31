// 제작소 '제작 규칙' 창 — 종류마다 확정한 형식과 '바로 만들기'. 값은 lib/studio/makeRules.ts · weekPlan.ts 에서만 (2026-12-31 대표 '모두 규칙으로 저장해서 인트라넷에서 바로 제작 가능하게만들어')
import { useAction, useApp } from '../../lib/app'
import { useRouter } from '../../lib/router'
import { classicDoc, type ClassicKey } from '../../lib/studio/classicModel'
import { makePath } from '../../lib/studio/makeTabs'
import { HOMEPAGE, MONTHLY, PACE_NOTE, pagesText, RULES, WAITING, type MakeRule } from '../../lib/studio/makeRules'
import { defaultTitle, weekOf } from '../../lib/studio/model'
import { BODY_TAGS } from '../../lib/studio/tags'
import { isReelLine, lineName, outlets, WEEK, type Line } from '../../lib/studio/weekPlan'
import { Badge, Button, Modal } from '../ui'
import './StudioGuide.css'

const DAY = '월화수목금토일'
/** '화 · 목 12시, 수 17시' */
function times(line: Line): string {
  if (line === 'route') return '찍은 지역마다 토 15시부터 네 편까지'
  const at = new Map<string, Set<number>>()
  for (const p of WEEK) if (p.line === line) at.set(p.hm, (at.get(p.hm) ?? new Set()).add(p.d))
  return [...at].map(([hm, d]) => `${d.size === 7 ? '매일' : [...d].map(x => DAY[x]).join(' · ')} ${Number(hm.slice(0, 2))}시`).join(', ')
}
const size = (r: MakeRule) => (r.pages ? `캐러셀 ${pagesText(r.pages)}` : `릴스 ${r.seconds}초 안팎`)
/** 원고나 촬영본에서 저절로 나오는 것은 그 화면으로, 나머지는 규칙대로 놓인 빈 편을 바로 엶 */
const GO: Partial<Record<Line, [string, string]>> = {
  trend: [makePath('trend'), '원고로 만들기'], route: [makePath('auto'), '한 주 편성에서 만들기'],
  curation: ['/review?m=video&series=curation', '릴스 만들기'], tips: ['/review?m=video&series=tips', '릴스 만들기'], spot: ['/review?m=video&series=spot', '릴스 만들기'],
}

export default function MakeRules({ onClose }: { onClose: () => void }) {
  const { api } = useApp()
  const { navigate } = useRouter()
  const { run, busy } = useAction()
  const make = async (r: MakeRule, blank = false) => {
    const go = blank ? null : GO[r.line]
    if (go) { onClose(); navigate(go[0]); return }
    const series = r.line as ClassicKey, doc = classicDoc(series, new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10), r.kinds), id = crypto.randomUUID()
    if (await run(() => api.saveStudio({ id, revision: 0, series, week: weekOf(), doc, title: defaultTitle(series, doc) }))) { onClose(); navigate(`/review?edit=${id}`) }
  }
  return <Modal title="제작 규칙" wide over onClose={onClose}>
    <div className="sg">
      <p className="sg-here"><b>올린 편의 형식을 그대로 저장해 두었습니다</b><span>한 주 편성은 이 규칙으로 저절로 만들어집니다. 따로 한 편이 필요할 때 단추를 누르세요.</span></p>
      <ul className="mr">
        <li className="mr-all"><header><h3>{HOMEPAGE.name}</h3><Badge>모든 콘텐츠</Badge></header>
          <dl>
            <div><dt>기준</dt><dd><b>{HOMEPAGE.rule}</b></dd></div>
            <div><dt>더할 것</dt><dd>{HOMEPAGE.more.map(m => <p key={m}>{m}</p>)}</dd></div>
            <div><dt>주의</dt><dd>{HOMEPAGE.never}</dd></div>
          </dl>
        </li>
        {RULES.map(r => <li key={r.line}>
          <header><h3>{lineName(r.line)}</h3><Button kind="outline" size="sm" disabled={busy} onClick={() => void make(r)}>{GO[r.line]?.[1] ?? '캐러셀 만들기'}</Button></header>
          <dl>
            <div><dt>형식</dt><dd>{size(r)}</dd></div>
            <div><dt>차례</dt><dd>{r.order.replaceAll('끝 장', '끝\u00a0장')}</dd></div>
            <div><dt>게시 글</dt><dd>{r.words}{r.text ? `, ${r.text[0].toLocaleString()}~${r.text[1].toLocaleString()}자` : ''}, 해시태그 {BODY_TAGS}개까지</dd></div>
            {isReelLine(r.line) && <div><dt>소리</dt><dd>{PACE_NOTE}</dd></div>}
            <div><dt>올릴 때</dt><dd>{times(r.line)}, {outlets(r.line).join(' · ')}</dd></div>
            <div><dt>근거</dt><dd>{r.from}</dd></div>
          </dl>
        </li>)}
        <li><header><h3>{MONTHLY.name}</h3><Button kind="outline" size="sm" disabled={busy} onClick={() => void make({ ...RULES[0], ...MONTHLY }, true)}>캐러셀 만들기</Button></header>
          <dl>
            <div><dt>형식</dt><dd>캐러셀 {pagesText(MONTHLY.pages)}</dd></div>
            <div><dt>차례</dt><dd>{MONTHLY.order.replaceAll('끝 장', '끝\u00a0장')}</dd></div>
            <div><dt>게시 글</dt><dd>{MONTHLY.words}, 해시태그 {BODY_TAGS}개까지</dd></div>
            <div><dt>자료</dt><dd>{MONTHLY.source}</dd></div>
            <div><dt>올릴 때</dt><dd>{MONTHLY.when}</dd></div>
            <div><dt>근거</dt><dd>{MONTHLY.from}</dd></div>
          </dl>
        </li>
        <li><header><h3>확정하면 더할 것</h3><Badge>확인 대기</Badge></header><ul>{WAITING.map(w => <li key={w}>{w}</li>)}</ul></li>
      </ul>
    </div>
  </Modal>
}
