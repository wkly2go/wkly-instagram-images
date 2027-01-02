import { createPortal } from 'react-dom'

/** 단축키 설명표 — 누르는 처리는 Shortcuts.tsx */
const SHORTCUTS: [string, string][] = [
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

export default function ShortcutsHelp({ close }: { close: () => void }) {
  return createPortal(
    <div className="scrim cmdk-scrim" onMouseDown={e => e.target === e.currentTarget && close()}>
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
