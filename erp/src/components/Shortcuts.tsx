import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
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

export const SHORTCUTS: [string, string][] = [
  ['Ctrl K', '찾기 · AI 에게 묻기 · 인터넷 검색'],
  ['Ctrl Enter', '(찾기 창에서) AI 에게 보내기'],
  ['Shift Enter', '(찾기 창에서) 인터넷 검색'],
  ['Alt 1 ~ 9', '메뉴 이동 (홈 · 보고서 결제 · 채팅 …)'],
  ['G H', '홈으로 (G 를 누르고 바로 다음 글자)'],
  ['G T', '개인 업무 (내 할 일)'],
  ['G P', '프로젝트'],
  ['G C', '채팅'],
  ['G A', '보고서 · 결재'],
  ['G D', '드라이브'],
  ['G W', '업무 · 근태'],
  ['Alt ↑ ↓', '채팅방 위 · 아래로'],
  ['Alt Shift ↑ ↓', '안 읽은 채팅방으로'],
  ['Esc', '채팅방 읽음 처리 · 창 닫기'],
  ['J K', '(채팅 › 활동) 아래 · 위 줄로 — ↑ ↓ 도 같음'],
  ['Enter', '(채팅 › 활동) 고른 알림 열기'],
  ['E', '(채팅 › 활동) 읽음으로'],
  ['T', '(채팅 › 활동) 이 알림으로 할 일 만들기'],
  ['/', '채팅 입력칸에서 명령 (/할일 · /결재 · /일정 · /ai)'],
  ['?', '이 단축키 보기'],
]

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
  return createPortal(
    <div className="scrim cmdk-scrim" onMouseDown={e => e.target === e.currentTarget && setOpen(false)}>
      <div className="cmdk keys-help" role="dialog" aria-label="단축키">
        <div className="row gap-6" style={{ padding: '12px 14px', borderBottom: '1px dashed var(--line)' }}>
          <b className="t-bodyb grow">단축키</b>
          <kbd>Esc</kbd>
        </div>
        <dl className="keys-list">
          {SHORTCUTS.map(([k, v]) => (
            <div key={k}>
              <dt>{k.split(' ').map(x => <kbd key={x}>{x}</kbd>)}</dt>
              <dd>{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </div>,
    document.body,
  )
}
