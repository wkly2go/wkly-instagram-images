import { createVisiblePoller } from '../lib/visiblePolling'
import { runTabTask } from '../lib/tabTask'
import { useEffect, useRef, useState } from 'react'
import { Bell, Volume2 } from 'lucide-react'
import { useApp } from '../lib/app'
import { relativeLabel } from '../lib/date'
import { normalizePath, useRouter } from '../lib/router'
import type { AppNotification } from '../lib/types'
import { Badge } from './ui'
import { PushToggle } from './PushSetup'
import { pushOn } from '../lib/push'
import { playAlert, setSoundLevel, soundLevel, type SoundLevel } from '../lib/sound'
import { NOTIF_PREVIEW_LINES, parseNotifBody } from '../lib/notifBody'

const seenKey = (userId: string) => `wkly-erp-notified-max:${userId}`

function readSeen(userId: string): number {
  try {
    return Number(localStorage.getItem(seenKey(userId))) || 0
  } catch {
    return 0
  }
}
function writeSeen(userId: string, n: number) {
  try {
    localStorage.setItem(seenKey(userId), String(n))
  } catch {
    /* noop */
  }
}

const canNotify = () => typeof window !== 'undefined' && 'Notification' in window

/** 상단 종: 알림함 + PC 알림 + 알람 시각 확인 */
// 알림을 누르면 가야 할 화면 — 예전 알림은 주소가 뭉뚱그려져(/ · /tasks · /payments) 있어 제목으로 바로잡는다.
export function notifPath(n: { link?: string | null; title: string }): string | null {
  const l = n.link ?? ''
  const t = n.title
  if (l === '/payments' && t.startsWith('기한 지난 결제')) return normalizePath('/payments?st=late')
  if (!l && t.includes('홈페이지 새 ')) return '/sales'
  if (l === '/tasks') return '/my'
  if (l === '/') {
    if (t.startsWith('재무 확인')) return normalizePath('/payments?st=late')
    if (t.startsWith('출근 기록')) return '/team?tab=attendance'
    if (t.startsWith('AI 지시 완료')) return '/agents'
    if (/기한 초과|지연 할 일|오늘 요약|마감 점검/.test(t)) return '/my'
  }
  return l ? normalizePath(l) : null
}

export function NotificationBell() {
  const { api, me } = useApp()
  const { navigate } = useRouter()
  const [open, setOpen] = useState(false)
  const [tick, setTick] = useState(0)
  const [perm] = useState<NotificationPermission | 'unsupported'>(canNotify() ? Notification.permission : 'unsupported')
  const box = useRef<HTMLDivElement>(null)
  const [snapshot, setSnapshot] = useState<{ userId: string; list: AppNotification[] } | null>(null)
  const list = snapshot?.userId === me.id ? snapshot.list : []
  const refreshRef = useRef<() => void>(() => undefined)
  const unread = list.filter(n => !n.read_at)
  // 알림함 거르기: 전체 · 멘션·답글 · 승인 · 할 일
  const [filter, setFilter] = useState<string | null>(null)
  const FILTERS: [string, string, (n: AppNotification) => boolean][] = [
    ['mention', '멘션 · 답글', n => n.kind === '멘션'],
    ['approval', '승인 · 보고', n => n.kind === '승인' || n.kind === '일일 보고' || n.kind === '결제'],
    ['task', '할 일', n => n.kind === '할 일' || n.kind === '알람'],
  ]
  const shown = filter ? list.filter(FILTERS.find(f => f[0] === filter)![2]) : list

  // 알림 변경만 구독하고 숨긴 탭에서는 조회하지 않음. 다른 탭은 메모리 방송으로 결과 공유.
  useEffect(() => {
    let alive = true
    let first = true
    let changed = false
    const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel(`wkly-notifications:${me.id}`)
    const accept = (value: AppNotification[]) => {
      if (alive) { first = false; setSnapshot({ userId: me.id, list: value }) }
    }
    if (channel) channel.onmessage = event => {
      if (event.data?.kind === 'snapshot' && Array.isArray(event.data.list)) accept(event.data.list)
      if (event.data?.kind === 'changed') refresh()
    }
    const poller = createVisiblePoller({
      load: async () => {
        const interval = changed ? 0 : 55_000
        changed = false
        // 새 탭의 첫 목록은 반드시 확보. 이후 주기 조회는 한 탭만 실행.
        if (first || !channel) return api.listNotifications(40)
        return runTabTask(`notifications:${me.id}`, interval, () => api.listNotifications(40))
      },
      onValue: value => {
        if (!value) return
        accept(value)
        channel?.postMessage({ kind: 'snapshot', list: value })
      }, onError: () => undefined,
      isVisible: () => document.visibilityState === 'visible', intervalMs: 60_000,
    })
    function refresh() { changed = true; void poller.refresh(true) }
    refreshRef.current = () => { first = true; refresh(); channel?.postMessage({ kind: 'changed' }) }
    const off = api.subscribeChanges(['notifications'], refresh, `user_id=eq.${me.id}`)
    document.addEventListener('visibilitychange', poller.visibilityChanged)
    window.addEventListener('wkly-notifications-changed', refresh)
    poller.setEnabled(true)
    return () => {
      alive = false; poller.stop(); off(); channel?.close()
      document.removeEventListener('visibilitychange', poller.visibilityChanged)
      window.removeEventListener('wkly-notifications-changed', refresh)
      refreshRef.current = () => undefined
    }
  }, [api, me.id])
  useEffect(() => { if (tick) refreshRef.current() }, [tick])

  // 푸시 알림을 눌러 들어온 경우(sw.js 가 주소 끝에 #n=번호 를 붙임): 그 알림을 읽음으로
  useEffect(() => {
    const m = window.location.hash.match(/^#n=(\d{1,15})$/)
    if (!m) return
    window.history.replaceState(null, '', window.location.pathname + window.location.search)
    void api.markNotificationsRead([Number(m[1])]).then(() => setTick(t => t + 1)).catch(() => undefined)
  }, [api])

  // 새 알림 → PC 알림 (처음 열 때는 기준점만 저장)
  useEffect(() => {
    if (!list.length) return
    const max = Math.max(...list.map(n => n.id))
    const seen = readSeen(me.id)
    // 새 알림 · 알람 → 크게 울림
    if (seen && list.some(x => x.id > seen && !x.read_at)) playAlert('notify')
    // PC 푸시가 켜져 있으면 서비스 워커가 띄우므로 여기서는 생략 (중복 방지)
    if (seen && perm === 'granted' && !pushOn()) {
      for (const n of list.filter(x => x.id > seen && !x.read_at).slice(0, 3)) {
        try {
          const pc = new Notification(`[${n.kind}] ${n.title}`, { body: n.body ?? undefined, tag: `wkly-${n.id}`, icon: '/icon-192.png' })
          pc.onclick = () => {
            window.focus()
            // 눌러 들어간 알림은 읽은 것으로 (예전엔 알림함에서 눌러야만 읽음이 됨)
            void api.markNotificationsRead([n.id]).then(() => setTick(t => t + 1)).catch(() => undefined)
            { const to = notifPath(n); if (to) navigate(to) }
            pc.close()
          }
        } catch {
          /* 일부 브라우저는 서비스 워커 알림만 허용 */
        }
      }
    }
    if (max > seen) writeSeen(me.id, max)
  }, [list, perm, navigate, me.id, api])

  // 바깥을 누르면 닫기
  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => box.current && !box.current.contains(e.target as Node) && setOpen(false)
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  const go = async (n: AppNotification) => {
    setOpen(false)
    if (!n.read_at) {
      await api.markNotificationsRead([n.id]).catch(() => undefined)
      setTick(t => t + 1)
    }
    { const to = notifPath(n); if (to) navigate(to) }
  }
  const readAll = async () => {
    await api.markNotificationsRead('all').catch(() => undefined)
    setTick(t => t + 1)
  }

  return (
    <div className={`bell${unread.length ? ' has-unread' : ''}`} ref={box}>
      <button type="button" className="quick-btn" onClick={() => setOpen(o => !o)} aria-expanded={open} aria-label={`알림 ${unread.length}개`} title="알림">
        <Bell size={14} />
        {unread.length > 0 && <span key={unread.length} className="count">{unread.length > 99 ? '99+' : unread.length}</span>}
      </button>
      {open && (
        <div className="notif-panel" role="dialog" aria-label="알림">
          <div className="head" style={{ background: 'var(--yellow)' }}>
            <span className="t-bodyb">알림</span>
            {unread.length > 0 && <Badge tone="red">{unread.length}</Badge>}
            <span className="grow" />
            <button type="button" className="btn btn-ghost btn-sm" onClick={readAll} disabled={!unread.length}>
              모두 읽음
            </button>
          </div>
          <div className="chips notif-filter">
            <button type="button" className={`chip ${!filter ? 'active' : ''}`} onClick={() => setFilter(null)}>
              전체
            </button>
            {FILTERS.map(([k, label, test]) => {
              const n = list.filter(x => test(x) && !x.read_at).length
              return (
                <button key={k} type="button" className={`chip ${filter === k ? 'active' : ''}`} onClick={() => setFilter(filter === k ? null : k)}>
                  {label}
                  {n > 0 ? ` ${n}` : ''}
                </button>
              )
            })}
          </div>
          {shown.length === 0 && <div className="empty">알림이 없습니다.</div>}
          {shown.map(n => (
            <div
              key={n.id}
              role="button"
              tabIndex={0}
              className={`notif ${n.read_at ? '' : 'unread'}`}
              onClick={() => go(n)}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  go(n)
                }
              }}
            >
              <span className="t-meta nowrap notif-kind">{n.kind}</span>
              <span className="col gap-2 grow" style={{ minWidth: 0 }}>
                <span className="t-smallb" style={{ whiteSpace: 'normal' }}>
                  {n.title}
                </span>
                {n.body && <NotifBodyView body={n.body} />}
              </span>
              <span className="t-meta" style={{ whiteSpace: 'nowrap' }}>
                {relativeLabel(n.created_at)}
              </span>
              <span className={`dot ${n.read_at ? 'read' : ''}`} aria-hidden="true" />
            </div>
          ))}
          <div className="head" style={{ position: 'static', borderTop: '1px solid var(--line)', borderBottom: 0 }}>
            <span className="t-cap">PC 알림 (창을 닫아도)</span>
            <PushToggle />
            <span className="grow" />
            <span className="t-cap">{me.role === 'admin' ? '매일 09:00 오늘 할 일 요약' : '급하지 않은 알림은 평일 아침에 한 번'}</span>
          </div>
          <SoundSetting />
        </div>
      )}
    </div>
  )
}

/** 알림음 크기: 크게 · 보통 · 끔 (+ 들어보기) */
function SoundSetting() {
  const [level, setLevel] = useState<SoundLevel>(soundLevel)
  const choose = (v: SoundLevel) => {
    setSoundLevel(v)
    setLevel(v)
    if (v !== 'off') playAlert('notify', true)
  }
  return (
    <div className="head" style={{ position: 'sticky', bottom: 0, borderBottom: 0, gap: 4 }}>
      <span className="t-cap">알림음</span>
      {(
        [
          ['loud', '크게'],
          ['normal', '보통'],
          ['off', '끔'],
        ] as const
      ).map(([v, label]) => (
        <button key={v} type="button" className={`btn btn-sm ${level === v ? 'btn-blue' : 'btn-ghost'}`} onClick={() => choose(v)} aria-pressed={level === v}>
          {label}
        </button>
      ))}
      <span className="grow" />
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => playAlert('notify', true)}>
        <Volume2 size={13} style={{ verticalAlign: -2 }} aria-hidden="true" /> 들어보기
      </button>
    </div>
  )
}

/** 알림 본문: 묶음 제목 · 항목 줄 · 늦은 항목은 빨간 점 · 근거 줄은 맨 아래 작게 · 길면 접기 */
function NotifBodyView({ body }: { body: string }) {
  const [more, setMore] = useState(false)
  const { lines, meta } = parseNotifBody(body)
  const long = lines.length > NOTIF_PREVIEW_LINES
  const shown = more || !long ? lines : lines.slice(0, NOTIF_PREVIEW_LINES)
  return (
    <span className="notif-body">
      {shown.map((l, i) =>
        l.kind === 'head' ? (
          <span key={i} className="nb-head">{l.text}</span>
        ) : l.kind === 'item' ? (
          <span key={i} className={`nb-item${l.late ? ' late' : ''}`}>
            <span className="nb-text">{l.text}</span>
            {l.detail.length > 0 && (
              <span className="nb-detail">
                {l.detail.map((d, j) => (
                  <span key={j} className={/\d+\s*일\s*(지남|지연|째)/.test(d) ? 'nb-late' : undefined}>
                    {j > 0 && <span className="nb-sep"> · </span>}
                    {d}
                  </span>
                ))}
              </span>
            )}
          </span>
        ) : (
          <span key={i} className="nb-line">{l.text}</span>
        ),
      )}
      {long && (
        <span
          role="button"
          tabIndex={0}
          className="nb-more"
          onClick={e => {
            e.stopPropagation()
            setMore(m => !m)
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              e.stopPropagation()
              setMore(m => !m)
            }
          }}
        >
          {more ? '접기' : `${lines.length - NOTIF_PREVIEW_LINES}줄 더 보기`}
        </span>
      )}
      {meta && (more || !long) && <span className="nb-meta">{meta}</span>}
    </span>
  )
}
