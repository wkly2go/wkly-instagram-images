// 메뉴 접기 (2026-12-20 대표 '제안 모두 실행해' — 제안 5번 ②): 30일 동안 안 쓴 기능이 12개 → 대표가 '계속 쓸 것 / 접을 것'을 직접 고름.
// 접은 메뉴는 모든 팀원의 왼쪽 메뉴에서 맨 아래 '접어 둔 메뉴' 묶음으로 옮겨질 뿐, 없어지지 않고 주소 · 검색으로도 그대로 열림.
import { useEffect, useState } from 'react'
import { useAction, useApp, useAsync } from '../lib/app'
import { FOLD_GROUP, unusedMenus, writeFoldedCache } from '../lib/menuFold'
import { NAV_GROUPS, TABS } from './Shell'
import { Button, SectionHead } from './ui'
import './AdminMenuFold.css'

export function AdminMenuFold() {
  const { api, version } = useApp()
  const { busy, run } = useAction()
  const { data } = useAsync(
    async () => {
      const [folded, cap] = await Promise.all([api.getFoldedMenus().catch(() => [] as string[]), api.adminCapability(false).catch(() => null)])
      const items = cap?.today?.metrics.adoption?.find(m => m.items?.some(i => typeof i.n === 'number'))?.items ?? []
      return { folded, unused: unusedMenus(items) }
    },
    [api, version],
    null as null | { folded: string[]; unused: string[] },
  )
  const [pick, setPick] = useState<string[] | null>(null)
  useEffect(() => {
    if (data && pick === null) setPick(data.folded)
  }, [data, pick])
  if (!data || !pick) return null

  const labelOf = (key: string) => TABS.find(t => t.key === key)?.label ?? key
  const toggle = (key: string) => setPick(p => (p ?? []).includes(key) ? (p ?? []).filter(k => k !== key) : [...(p ?? []), key])
  const dirty = [...pick].sort().join() !== [...data.folded].sort().join()
  const idle = data.unused.filter(k => !pick.includes(k))
  const save = () =>
    run(async () => {
      await api.setFoldedMenus(pick)
      writeFoldedCache(pick.filter(k => k !== 'admin'))
    }, pick.length ? `메뉴 ${pick.length}개를 '${FOLD_GROUP}' 묶음으로 옮겼습니다. 다른 팀원 화면은 다음에 열 때 바뀝니다.` : '접어 둔 메뉴를 모두 원래 자리로 돌렸습니다.')

  return (
    <section className="section mfold" aria-label="메뉴 접기">
      <SectionHead title="메뉴 접기" count={pick.length ? `접어 둠 ${pick.length}` : undefined} right={<span className="t-cap">체크한 메뉴는 모든 팀원의 왼쪽 메뉴 맨 아래 ‘{FOLD_GROUP}’ 묶음으로 옮겨집니다 · 없애지 않음</span>} />
      <div className="mfold-groups">
        {NAV_GROUPS.map(g => (
          <fieldset key={g.label} className="mfold-g">
            <legend>{g.label}</legend>
            {g.tabs.map(key => (
              <label key={key} className="mfold-i">
                <input type="checkbox" checked={pick.includes(key)} disabled={key === 'admin' || busy} onChange={() => toggle(key)} />
                <span>{labelOf(key)}</span>
                {key === 'admin' ? <span className="t-cap">접을 수 없음</span> : data.unused.includes(key) ? <span className="t-cap">30일 기록 없음</span> : null}
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="mfold-acts">
        {idle.length > 0 && (
          <Button kind="outline" size="sm" disabled={busy} onClick={() => setPick(p => [...new Set([...(p ?? []), ...idle])])}>
            기록 없는 메뉴 {idle.length}개 고르기
          </Button>
        )}
        {pick.length > 0 && (
          <Button kind="outline" size="sm" disabled={busy} onClick={() => setPick([])}>
            모두 풀기
          </Button>
        )}
        <Button size="sm" disabled={busy || !dirty} onClick={save}>
          저장
        </Button>
      </div>
    </section>
  )
}
