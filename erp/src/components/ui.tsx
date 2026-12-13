import { useFirstLoading } from '../lib/app'
import { useEffect, useRef, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { X } from 'lucide-react'
import { detailSlot, usePanelWide } from './RightPanel'
import type { ApprovalStatus, LogKind, ProjectStatus, TaskStatus, TodayStatus } from '../lib/types'

type BtnKind = 'blue' | 'yellow' | 'outline' | 'ghost'

export function Button({ kind = 'blue', size, block, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { kind?: BtnKind; size?: 'sm'; block?: boolean }) {
  return <button type="button" className={`btn btn-${kind} ${size === 'sm' ? 'btn-sm' : ''} ${block ? 'btn-block' : ''} ${className}`} {...rest} />
}

export type Tone = 'outline' | 'yellow' | 'acid' | 'blue' | 'red' | 'paper' | 'gray' | 'green'

export function Badge({ tone = 'outline', children, title }: { tone?: Tone; children: ReactNode; title?: string }) {
  return (
    <span className={`badge ${tone}`} title={title}>
      {children}
    </span>
  )
}

const STATUS_TONE: Record<string, Tone> = {
  대기: 'yellow',
  승인: 'acid',
  반려: 'gray',
  취소: 'paper',
  문의: 'outline',
  진행: 'blue',
  NIC: 'red',
  완료: 'acid',
  보류: 'paper',
  '할 일': 'outline',
  '진행 중': 'blue',
  지연: 'red',
}

export function StatusBadge({ status }: { status: ApprovalStatus | ProjectStatus | TaskStatus | '지연' }) {
  return (
    <Badge tone={STATUS_TONE[status] ?? 'outline'} title={status === 'NIC' ? 'Not In Contract · 계약 전' : undefined}>
      {status}
    </Badge>
  )
}

export function KindBadge({ kind }: { kind: LogKind | string }) {
  return <Badge tone={kind.startsWith('메일') ? 'yellow' : 'outline'}>{kind}</Badge>
}

const TODAY_TONE: Record<TodayStatus | '미출근', Tone> = { 출근: 'acid', 외근: 'yellow', 현장: 'yellow', 미팅: 'yellow', 재택: 'outline', 휴가: 'paper', 퇴근: 'paper', 미출근: 'gray' }
export function TodayBadge({ status }: { status: TodayStatus | '미출근' }) {
  return <Badge tone={TODAY_TONE[status] ?? 'outline'}>{status}</Badge>
}

export function Chip({ active, onClick, children, className, title }: { active?: boolean; onClick?: () => void; children: ReactNode; className?: string; title?: string }) {
  return (
    <button type="button" className={`chip ${active ? 'active' : ''}${className ? ' ' + className : ''}`} onClick={onClick} aria-pressed={!!active} title={title}>
      {children}
    </button>
  )
}

/** 이름별 고정 색 (노랑 · 블루 · 그린 · acid · 연블루) — 같은 사람은 늘 같은 색 */
export function toneOf(name: string | null | undefined): string {
  const n = Array.from(name ?? '').reduce((h, c) => (h * 31 + c.codePointAt(0)!) >>> 0, 7)
  return ['', 'c1', 'c2', 'c3', 'c4'][n % 5]
}

export function Avatar({ name, size }: { name: string | null | undefined; size?: 'sm' | 'xs' }) {
  const ch = Array.from((name ?? '?').trim())[0] ?? '?'
  return (
    <span className={`avatar ${size ?? ''} ${toneOf(name)}`} aria-hidden="true">
      {ch}
    </span>
  )
}

export function SectionHead({ title, count, right }: { title: string; count?: number | string; right?: ReactNode }) {
  return (
    <div className="section-h">
      <h2 className="t-bodyb section-title">{title}</h2>
      {count !== undefined && <Badge tone="yellow">{count}</Badge>}
      {right && <span className="more">{right}</span>}
    </div>
  )
}

/** 보고서 · 자료 종류별 색: 어디서나 같은 종류는 같은 색 */
const KIND_TONE: Record<string, Tone> = {
  '업무 보고': 'blue',
  '일일 보고': 'acid',
  회의록: 'green' as Tone,
  '메일 발송': 'yellow',
  프로젝트: 'green' as Tone,
  거래처: 'paper',
  '할 일': 'outline',
  지출: 'red',
  '홍보 게시': 'yellow',
  '회의 결정': 'blue',
  제안: 'acid',
  '구매 · 계약': 'paper',
  '거래처 리포트': 'blue',
  팝업: 'yellow',
  브랜드: 'acid',
  트렌드: 'green' as Tone,
  경쟁사: 'red',
  인터뷰: 'paper',
  기타: 'gray',
}
export function KindTag({ kind }: { kind: string }) {
  return <Badge tone={KIND_TONE[kind] ?? 'outline'}>{kind}</Badge>
}

export function Empty({ children }: { children: ReactNode }) {
  // 처음 불러오는 동안에는 '없습니다' 대신 뼈대 줄 (내용이 오면 바로 바뀜)
  if (useFirstLoading())
    return (
      <div className="empty loading" aria-busy="true" aria-label="불러오는 중">
        <i />
        <i />
        <i />
      </div>
    )
  return <div className="empty">{children}</div>
}

export function Field({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`label ${className}`}>
      <span>{label}</span>
      {children}
    </label>
  )
}

export function Modal({ title, onClose, children, actions, wide }: { title: string; onClose: () => void; children: ReactNode; actions?: ReactNode; wide?: boolean }) {
  // 넓은 화면의 결과 칸은 비모달이므로 배경 탐색과 기존 탭 순서를 유지한다.
  const panelWide = usePanelWide()
  const inSidePanel = !!(panelWide && detailSlot?.isConnected)
  const dialogRef = useRef<HTMLElement | null>(null)
  // 자식의 autoFocus가 실행되기 전에 창을 연 컨트롤을 기억한다.
  const returnFocusRef = useRef<HTMLElement | null>(document.activeElement instanceof HTMLElement ? document.activeElement : null)
  const closeRef = useRef(onClose)
  closeRef.current = onClose

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    const previousFocus = returnFocusRef.current
    const focusFrame = !inSidePanel ? requestAnimationFrame(() => {
      // 자식 입력칸의 autofocus는 존중하고, 기본은 제목을 포함한 창에 초점을 둔다.
      if (!dialog.contains(document.activeElement)) dialog.focus({ preventScroll: true })
    }) : undefined

    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return
      const owningDialog = e.target instanceof Element ? e.target.closest('[role="dialog"], [role="alertdialog"]') : null
      // 삭제 확인·검색 등 위에 열린 창에서 누른 키가 뒤쪽 창까지 닫지 않게 한다.
      if (owningDialog && owningDialog !== dialog) return
      if (e.key === 'Escape') {
        e.preventDefault()
        closeRef.current()
        return
      }
      if (inSidePanel || e.key !== 'Tab') return
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>(
        'a[href], button, input, select, textarea, summary, [tabindex]',
      )).filter(el => el.tabIndex >= 0 && !el.matches(':disabled') && !el.closest('[inert]') && el.getClientRects().length > 0)
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      const active = document.activeElement
      if (!first) {
        e.preventDefault()
        dialog.focus({ preventScroll: true })
      } else if (e.shiftKey && (active === first || active === dialog || !dialog.contains(active))) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
        e.preventDefault()
        first.focus()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (focusFrame !== undefined) cancelAnimationFrame(focusFrame)
      if (!inSidePanel && previousFocus?.isConnected && (dialog.contains(document.activeElement) || document.activeElement === document.body)) {
        previousFocus.focus({ preventScroll: true })
      }
    }
  }, [inSidePanel])
  // 전체 공통 (대표 지시 2026-10-17): 넓은 화면에서는 팝업 대신 결과 칸 자리에 왼쪽→오른쪽으로 펼쳐짐
  if (inSidePanel && detailSlot) {
    return createPortal(
      <aside ref={el => { dialogRef.current = el }} className="detail-col modal-col" role="dialog" aria-label={title}>
        <div className="detail-head">
          <span className="grow truncate">{title}</span>
          <button type="button" className="icon-btn sm" onClick={onClose} aria-label="닫기" title="닫기">
            <X size={14} />
          </button>
        </div>
        <div className="detail-body col gap-10">
          {children}
          {actions && <div className="dialog-actions">{actions}</div>}
        </div>
      </aside>,
      detailSlot,
    )
  }
  return (
    <div className="scrim" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div ref={el => { dialogRef.current = el }} className={`dialog ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="inner">
          <div className="row">
            <h2 className="t-title grow">{title}</h2>
            <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">
              <X size={18} />
            </button>
          </div>
          {children}
          {actions && <div className="dialog-actions">{actions}</div>}
        </div>
      </div>
    </div>
  )
}

export function Loading() {
  return <div className="empty" role="status" aria-live="polite">불러오는 중…</div>
}

/** 근태 상태 점 (출근 · 외근 · 미팅 · 재택 · 휴가 · 퇴근) — 사진 · 이름 옆 */
const PRESENCE: Record<string, string> = { 출근: 'in', 외근: 'out', 현장: 'out', 미팅: 'out', 재택: 'home', 휴가: 'off', 퇴근: 'off' }
export function Presence({ status, className = '' }: { status?: string | null; className?: string }) {
  if (!status) return null
  return <span className={`presence ${PRESENCE[status] ?? 'off'} ${className}`} title={status} aria-label={status} role="img" />
}

/**
 * 글 속 주소를 누를 수 있는 링크로 (2026-10-28 "AI 보고 링크를 복사해서 붙여넣기 하지 말고 클릭하면 이 위치에서 열리게")
 *  - https://… 와 [이름](https://…) 모두. 누르면 오른쪽 인터넷 창에서 열림 (WebSearch 의 링크 가로채기)
 */
const LINK_RE = /\[([^\]\n]{1,120})\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<>"'`]+)/g
/**
 * 모든 링크 활성화 (2026-11-12 대표 지시 "모든 링크는 활성화 시켜")
 *  - https://… · [이름](https://…) 에 더해, 'www.…' 와 'xxx.co.kr/…' 처럼 주소만 적힌 것, 메일 주소(mailto)도 링크로
 *  - 도메인은 흔한 끝자리(.com · .kr · .co.kr · .net · .org · .io · .ai 등)만 — 파일 이름(report.pdf) · 숫자(1.5) 는 링크로 안 바꿈
 */
const TLD = '(?:co\\.kr|or\\.kr|go\\.kr|ac\\.kr|ne\\.kr|re\\.kr|com|net|org|kr|io|ai|co|me|so|app|dev|shop|store|studio|design|xyz|info|biz|tv|jp|cn|uk|de|fr|it|es|us|eu|asia|global|page|site|link|ly)'
const FULL_LINK_RE = new RegExp(
  '\\[([^\\]\\n]{1,120})\\]\\((https?:\\/\\/[^\\s)]+)\\)' + // [이름](주소)
    '|(https?:\\/\\/[^\\s<>"\'`]+)' + // https://…
    '|([A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\\.[A-Za-z0-9-]+)*\\.[A-Za-z]{2,})' + // 메일 주소
    `|(?<![\\w@./-])((?:www\\.)?[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\\.[A-Za-z0-9-]+)*\\.${TLD}(?![A-Za-z0-9-])(?:\\/[^\\s<>"'\`]*)?)`, // www.… · xxx.co.kr
  'g',
)
export function Linkify({ text }: { text: string | null | undefined }) {
  if (!text) return null
  const out: (string | JSX.Element)[] = []
  let last = 0
  let k = 0
  for (const m of text.matchAll(FULL_LINK_RE)) {
    const at = m.index ?? 0
    const isMail = !!m[4]
    let url = m[2] ?? m[3] ?? m[4] ?? m[5]
    let label = m[1] ?? url
    let tail = ''
    if (!m[2]) {
      // 문장 끝 마침표 · 쉼표 · 닫는 괄호는 주소에서 뺌
      const t = url.match(/[.,;:!?)\]}'"]+$/)
      if (t) {
        tail = t[0]
        url = url.slice(0, -tail.length)
        label = url
      }
    }
    const href = isMail ? `mailto:${url}` : /^https?:\/\//i.test(url) ? url : `https://${url}`
    out.push(text.slice(last, at))
    out.push(
      <a key={k++} href={href} className="auto-link" target={isMail ? undefined : '_blank'} rel="noopener noreferrer" title={href} onClick={e => e.stopPropagation()}>
        {label.length > 70 ? `${label.slice(0, 67)}…` : label}
      </a>,
    )
    if (tail) out.push(tail)
    last = at + m[0].length
  }
  out.push(text.slice(last))
  return <>{out}</>
}

/** 입력칸 아래: 적힌 주소를 바로 눌러 열 수 있게 (2026-10-28 "메모 링크 클릭할 수 있게") · 창 위에서 열리므로 새 창으로 */
export function TextLinks({ text }: { text: string | null | undefined }) {
  if (!text) return null
  const urls = [...new Set([...text.matchAll(LINK_RE)].map(m => (m[2] ?? m[3]).replace(/[.,;:!?)\]}'"]+$/, '')))]
  if (!urls.length) return null
  const label = (u: string) => {
    if (/docs\.google\.com\/spreadsheets/.test(u)) return '구글 시트'
    if (/docs\.google\.com\/document/.test(u)) return '구글 문서'
    if (/docs\.google\.com\/presentation/.test(u)) return '구글 슬라이드'
    if (/drive\.google\.com/.test(u)) return '구글 드라이브'
    try {
      return new URL(u).hostname.replace(/^www\./, '')
    } catch {
      return u
    }
  }
  return (
    <div className="text-links">
      {urls.map(u => (
        <a key={u} href={u} target="_blank" rel="noopener noreferrer" data-external="" className="chip text-link" title={u}>
          ↗ {label(u)} 열기
        </a>
      ))}
    </div>
  )
}

/**
 * 화면 전환 탭 (2026-10-28 "상부 아이콘을 쉽게 보고 구분되게"): 밑줄 탭 + 아이콘, 한 줄 · 넘치면 옆으로 밀기
 * 필터 칩(둥근 버튼)과 모양을 달리해 '어느 화면인지'와 '무엇을 거르는지'가 구분되게
 */
export function ViewTabs<K extends string | null>({ items, active, onPick, label }: { items: { key: K; label: string; icon?: ReactNode; count?: number }[]; active: K; onPick: (k: K) => void; label: string }) {
  return (
    <nav className="view-tabs" role="tablist" aria-label={label}>
      {items.map(it => (
        <button key={String(it.key)} type="button" role="tab" aria-selected={active === it.key} className={`view-tab${active === it.key ? ' on' : ''}`} onClick={() => onPick(it.key)}>
          {it.icon}
          <span>{it.label}</span>
          {!!it.count && <span className="view-tab-n">{it.count}</span>}
        </button>
      ))}
    </nav>
  )
}

/** 이름표가 붙은 필터 묶음: [상태] 진행 · 기획 · 전체 */
export function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="filter-group" role="group" aria-label={label}>
      <span className="filter-label">{label}</span>
      <div className="seg">{children}</div>
    </div>
  )
}

/** 반복되는 사용법 문구 대신 '?' 하나 — 마우스를 올리거나 누르면 설명 (대표 지시 2026-11-01 "반복 문구 사용성 개선") */
export function Help({ text }: { text: string }) {
  return (
    <span className="help-q" tabIndex={0} role="note" aria-label={text} title={text}>
      ?
    </span>
  )
}
