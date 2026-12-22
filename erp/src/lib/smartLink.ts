// 채팅 글 속 인트라넷 주소 → 카드로 보여 줄 대상(종류 · id).
// 주소 찾기는 lib/linkPattern.ts(Linkify 와 같은 규칙) · 인트라넷 주소 판정은 lib/inAppLink.ts 를 그대로 씀.
// 바깥 주소는 대상이 아님(바깥 페이지를 읽어 오지 않음). 화면 부품을 끌어오지 않음.
import { fullLinkRe } from './linkPattern.ts'
import { inAppPath } from './inAppLink.ts'

export type SmartKind = 'project' | 'task' | 'board' | 'approval' | 'client'
export interface SmartLink {
  kind: SmartKind
  id: string
  /** 눌렀을 때 옮길 경로(쿼리 포함) — 경로 끝 빗금만 뗀 것('/projects/?id=' → '/projects?id=') */
  path: string
}

/** 한 글에 보여 줄 카드 수 */
export const SMART_LINK_MAX = 3
/** 한 글에서 찾아 둘 후보 수 — 앞의 주소가 지워진 id 여도 뒤의 주소 카드가 나오게 넉넉히(보여 줄 때 SMART_LINK_MAX 로 자름) */
export const SMART_LINK_SCAN = 6

const ID = /^[\w-]{1,64}$/

/** 인트라넷 경로(쿼리 포함) → 대상. 대상을 가리키지 않는 화면 주소는 null */
export function parseSmartPath(path: string): SmartLink | null {
  const cut = path.indexOf('?')
  if (cut < 0) return null
  const pathname = path.slice(0, cut).replace(/\/+$/, '') || '/'
  const q = new URLSearchParams(path.slice(cut + 1).split('#')[0])
  const pick = (key: string) => {
    const v = q.get(key)
    return v && ID.test(v) ? v : null
  }
  let kind: SmartKind | null = null
  let id: string | null = null
  if (pathname === '/projects') {
    // 할 일 주소(?view=mine&task=…)가 프로젝트 주소보다 먼저
    id = pick('task')
    kind = id ? 'task' : 'project'
    if (!id) id = pick('id')
  } else if (pathname === '/board') {
    kind = 'board'
    id = pick('id')
  } else if (pathname === '/approvals') {
    kind = 'approval'
    id = pick('id')
  } else if (pathname === '/clients') {
    kind = 'client'
    id = pick('id')
  }
  return kind && id ? { kind, id, path: pathname + path.slice(cut) } : null
}

/** 주소 하나 → 대상 (우리 인트라넷 주소가 아니면 null) */
export function parseSmartLink(url: string, origin: string): SmartLink | null {
  const href = /^https?:\/\//i.test(url) ? url : `https://${url}`
  const path = inAppPath(href, origin)
  return path ? parseSmartPath(path) : null
}

/** 글 속 인트라넷 주소들 → 대상 목록 (같은 대상은 한 번 · 후보는 최대 SMART_LINK_SCAN 개 — 카드는 이름을 찾은 것 중 SMART_LINK_MAX 개만) */
export function smartLinks(text: string | null | undefined, origin: string): SmartLink[] {
  if (!text || !text.includes('?')) return []
  const out: SmartLink[] = []
  for (const m of text.matchAll(fullLinkRe())) {
    if (m[4]) continue // 메일 주소
    let url = m[2] ?? m[3] ?? m[5]
    if (!url) continue
    // 문장 끝 마침표 · 쉼표 · 닫는 괄호는 주소에서 뺌 (Linkify 와 같게)
    if (!m[2]) url = url.replace(/[.,;:!?)\]}'"]+$/, '')
    const hit = parseSmartLink(url, origin)
    if (!hit || out.some(o => o.kind === hit.kind && o.id === hit.id)) continue
    out.push(hit)
    if (out.length >= SMART_LINK_SCAN) break
  }
  return out
}
