import { useEffect, useState } from 'react'
import { Building2, CheckSquare, FolderOpen, PenLine, Stamp } from 'lucide-react'
import { useApp } from '../lib/app'
import type { Api } from '../lib/api'
import { Link } from '../lib/router'
import { todayKey } from '../lib/date'
import type { SmartKind, SmartLink } from '../lib/smartLink'
import { useCardData } from './ChatCards'
import './SmartLinkCards.css'

/**
 * 채팅 글 속 인트라넷 주소 → 카드 (종류 · 이름 · 상태 한 낱말).
 *  - 이름 · 상태는 이미 있는 목록에서만 찾음(할 일 · 결재는 방이 불러 둔 것 먼저) · 종류마다 한 번 불러 잠깐 기억
 *  - 못 찾은 id(지워짐 · 볼 수 없음)는 아무것도 안 그림 — 글 속 링크는 그대로
 *  - 바깥 주소는 다루지 않음(바깥 페이지를 읽지 않음)
 */
interface Info { title: string; status: string; warn?: boolean }
type InfoMap = Map<string, Info>

const KEEP_MS = 60_000
const cache = new WeakMap<Api, Partial<Record<SmartKind, { at: number; p: Promise<InfoMap> }>>>()

const taskInfo = (t: { title: string; status: string; due_date?: string | null }): Info => {
  const late = !!t.due_date && t.status !== '완료' && t.due_date < todayKey()
  return { title: t.title, status: late ? '지연' : t.status, warn: late }
}
const approvalInfo = (a: { title: string; status: string }): Info => ({ title: a.title, status: a.status, warn: a.status === '반려' })

async function fetchKind(api: Api, kind: SmartKind): Promise<InfoMap> {
  if (kind === 'project') return new Map((await api.listProjects()).map(p => [p.id, { title: p.code ? `${p.code} ${p.name}` : p.name, status: p.status ?? '' }]))
  if (kind === 'task') return new Map((await api.listTasks()).map(t => [t.id, taskInfo(t)]))
  if (kind === 'approval') return new Map((await api.listApprovals()).map(a => [a.id, approvalInfo(a)]))
  if (kind === 'board') return new Map((await api.listAllBoards()).map(b => [b.id, { title: b.title, status: b.is_template ? '템플릿' : b.project_id ? '프로젝트' : '공통' }]))
  return new Map((await api.listClients()).map(c => [c.id, { title: c.name, status: c.category }]))
}

function loadKind(api: Api, kind: SmartKind): Promise<InfoMap> {
  let per = cache.get(api)
  if (!per) cache.set(api, (per = {}))
  const hit = per[kind]
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.p
  const p = fetchKind(api, kind).catch(() => {
    delete per[kind] // 실패는 기억하지 않음
    return new Map() as InfoMap
  })
  per[kind] = { at: Date.now(), p }
  return p
}

const KIND: Record<SmartKind, { label: string; icon: typeof FolderOpen }> = {
  project: { label: '프로젝트', icon: FolderOpen },
  task: { label: '할 일', icon: CheckSquare },
  approval: { label: '결재', icon: Stamp },
  board: { label: '화이트보드', icon: PenLine },
  client: { label: '거래처', icon: Building2 },
}

export default function SmartLinkCards({ links }: { links: SmartLink[] }) {
  const { api } = useApp()
  const loaded = useCardData()
  const [found, setFound] = useState<Record<string, Info>>({})
  const key = links.map(l => `${l.kind}:${l.id}`).join('|')

  useEffect(() => {
    let live = true
    const kinds = [...new Set(links.map(l => l.kind))].filter(k => !(loaded && (k === 'task' || k === 'approval')))
    Promise.all(kinds.map(k => loadKind(api, k).then(map => [k, map] as const))).then(pairs => {
      if (!live) return
      const next: Record<string, Info> = {}
      for (const [k, map] of pairs) for (const l of links) if (l.kind === k && map.has(l.id)) next[`${k}:${l.id}`] = map.get(l.id)!
      setFound(next)
    })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, key, !!loaded])

  const infoOf = (l: SmartLink): Info | undefined => {
    if (loaded && l.kind === 'task') { const t = loaded.tasks.find(x => x.id === l.id); return t && taskInfo(t) }
    if (loaded && l.kind === 'approval') { const a = loaded.approvals.find(x => x.id === l.id); return a && approvalInfo(a) }
    return found[`${l.kind}:${l.id}`]
  }
  const shown = links.map(l => ({ l, info: infoOf(l) })).filter((x): x is { l: SmartLink; info: Info } => !!x.info)
  if (!shown.length) return null
  return (
    <div className="smart-links">
      {shown.map(({ l, info }) => {
        const Icon = KIND[l.kind].icon
        return (
          <Link key={`${l.kind}:${l.id}`} to={l.path} className="smart-link" title={`${KIND[l.kind].label} 열기`}>
            <span className="smart-link-kind"><Icon size={13} /> {KIND[l.kind].label}</span>
            <b className="smart-link-title">{info.title}</b>
            {info.status && <span className={`smart-link-status${info.warn ? ' warn' : ''}`}>{info.status}</span>}
          </Link>
        )
      })}
    </div>
  )
}
