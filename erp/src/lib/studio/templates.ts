// 저장해 둔 템플릿 (2026-12-23 대표 '저장된 템플릿에 맞춰 제작 가능하도록 · 템플릿을 고를 수도있게' · DB 20261224010000_studio_templates)
//  - 캐러셀은 지금 인스타그램 디자인 네 가지만(확정 전 새 디자인은 담지 않음), 릴스는 촬영 영상 편집 요청의 설정
//  - 고르면 새 콘텐츠에 복사될 뿐 — 제작 · 요청을 저절로 시작하지 않음
import type { VideoEditInput } from '../videoEdits'
import type { ClassicKey } from './classicModel'
import type { StudioDoc } from './model'

export type ReelBody = Pick<VideoEditInput, 'template' | 'target_seconds' | 'review_script' | 'instructions' | 'look'>
interface Saved { id: string; name: string; created_by: string | null; created_at: string }
export type CarouselTemplate = Saved & { kind: 'carousel'; series: ClassicKey; body: StudioDoc }
export type ReelTemplate = Saved & { kind: 'reel'; series: null; body: ReelBody }
export type Template = CarouselTemplate | ReelTemplate
export type NewTemplate = Omit<CarouselTemplate, keyof Saved> & { name: string } | Omit<ReelTemplate, keyof Saved> & { name: string }

/** 고치기 · 지우기는 만든 사람과 관리자만 */
export const canRemoveTemplate = (me: { id: string; role: string }, t: Saved) => me.role === 'admin' || t.created_by === me.id
export const reelBody = (f: VideoEditInput): ReelBody => ({ template: f.template, target_seconds: f.target_seconds, review_script: f.review_script, instructions: f.instructions.trim(), ...(f.look && Object.keys(f.look).length ? { look: f.look } : {}) })
/** 릴스 템플릿을 요청에 담기. 이미 적은 지시(기간 · 장소 등)는 지우지 않고, 앞서 고른 템플릿의 지시만 새것으로 바꿈 */
export function withReel(f: VideoEditInput, body: ReelBody, before?: ReelBody): VideoEditInput {
  let own = f.instructions.trim()
  if (before?.instructions && own.includes(before.instructions)) own = own.replace(before.instructions, () => '').trim()
  return { ...f, ...body, look: body.look ?? null, instructions: [own, own.includes(body.instructions) ? '' : body.instructions].filter(Boolean).join('\n').slice(0, 2000) }
}
