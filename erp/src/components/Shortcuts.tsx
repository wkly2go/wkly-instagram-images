import { lazy, Suspense, useEffect, useState } from 'react'
import { useApp } from '../lib/app'
import { useRouter } from '../lib/router'
import { TABS } from './Shell'

/**
 * 단축키 (2026-10-23 "손에 붙게")
 *  - ? 단축키 보기 · Alt+1~9 메뉴 이동 · Ctrl K 찾기
 *  - 채팅: Alt+↑↓ 방 이동 · Alt+Shift+↑↓ 안 읽은 방 · Esc 읽음 처리 (Chat 화면에서 처리)
 */
const typing = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))
}

/** 설명표는 ? 를 누를 때만 불러옴 (첫 화면 묶음에 넣지 않음) */
const Help = lazy(() => import('./ShortcutsHelp'))

/** G 다음 글자 → 메뉴 (Linear 식 이동 키 · 2026-12-22 그룹웨어 리서치) */
export const GO_KEYS: Record<string, string> = { h: '/', t: '/my', p: '/projects', c: '/chat', a: '/approvals', d: '/drive', w: '/team' }

export function Shortcuts() {
  const { me } = useApp()
  const { navigate } = useRouter()
  const [open, setOpen] = useState(false)
  useEffect(() => {
    let goAt = 0
    const onKey = (e: KeyboardEvent) => {
      // 입력 칸 · 조합 중 · 다른 키와 함께일 때는 건드리지 않음(아이폰 입력이 막히지 않게)
      if (!typing(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing) {
        // 한글 자판이면 e.key 가 'ㅎ' 이므로 자판 자리(e.code)로 봄
        const k = /^Key[A-Z]$/.test(e.code) ? e.code.slice(3).toLowerCase() : ''
        if (goAt && Date.now() - goAt < 1200 && GO_KEYS[k]) {
          goAt = 0
          e.preventDefault()
          navigate(GO_KEYS[k])
          return
        }
        goAt = k === 'g' && !e.shiftKey ? Date.now() : 0
      }
      if (e.key === 'Escape' && open) return setOpen(false)
      if (e.altKey && !e.ctrlKey && !e.metaKey && /^Digit[1-9]$/.test(e.code)) {
        const tabs = TABS.filter(t => !t.admin || me.role === 'admin')
        const t = tabs[Number(e.code.slice(5)) - 1]
        if (t) {
          e.preventDefault()
          navigate(t.path)
        }
        return
      }
      if (e.key === '?' && !typing(e.target) && !e.ctrlKey && !e.metaKey) {
        e.preventDefault()
        setOpen(v => !v)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, me.role, navigate])
  if (!open) return null
  return <Suspense fallback={null}><Help close={() => setOpen(false)} /></Suspense>
}
