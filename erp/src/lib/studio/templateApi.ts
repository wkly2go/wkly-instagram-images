// 저장해 둔 템플릿 통신 (DB 20261224010000_studio_templates · 규칙은 templates.ts)
import type { SupabaseClient } from '@supabase/supabase-js'
import { ApiError } from '../api'
import type { NewTemplate, Template } from './templates'
import { demoTrash, putTrash } from './trashApi'

export interface TemplateApi {
  studioTemplates<K extends Template['kind']>(kind: K): Promise<Extract<Template, { kind: K }>[]>
  saveStudioTemplate(x: NewTemplate): Promise<void>
  /** 이름을 바꾸거나, body 를 주면 내용까지 새것으로. 이미 만든 콘텐츠는 그대로 */
  updateStudioTemplate(id: string, name: string, body?: Template['body']): Promise<void>
  /** 지우기 — '드랍한 게시물'에서 되살릴 수 있음 */
  removeStudioTemplate(id: string): Promise<void>
}

export function createSupabaseTemplateApi(sb: SupabaseClient): TemplateApi {
  return {
    async studioTemplates(kind) {
      const r = await sb.from('studio_templates').select('id,kind,series,name,body,created_by,created_at').eq('kind', kind).order('created_at', { ascending: false }).limit(200)
      if (r.error) throw new ApiError(r.error.message)
      return (r.data ?? []) as never
    },
    async saveStudioTemplate(x) { const r = await sb.rpc('studio_template_save', { p_id: crypto.randomUUID(), p_kind: x.kind, p_series: x.series, p_name: x.name, p_body: x.body }); if (r.error) throw new ApiError(r.error.message) },
    async updateStudioTemplate(id, name, body) { const r = await sb.rpc('studio_template_update', { p_id: id, p_name: name, p_body: body ?? null }); if (r.error) throw new ApiError(r.error.message) },
    async removeStudioTemplate(id) { await putTrash(sb, 'template', id) },
  }
}

/** 체험 모드 — 메모리에서만 */
export function createDemoTemplateApi(me: () => string): TemplateApi {
  let all: Template[] = []
  return {
    async studioTemplates(kind) { return structuredClone(all.filter(t => t.kind === kind)) as never },
    async saveStudioTemplate(x) {
      if (all.some(t => t.kind === x.kind && t.name.trim() === x.name.trim())) throw new ApiError('같은 이름의 템플릿이 있습니다. 다른 이름을 적어 주세요.')
      all = [{ ...structuredClone(x), id: crypto.randomUUID(), created_by: me(), created_at: new Date().toISOString() }, ...all]
    },
    async updateStudioTemplate(id, name, body) {
      const t = all.find(x => x.id === id)
      if (!t) throw new ApiError('이미 지웠거나 없는 템플릿입니다.')
      if (all.some(x => x.id !== id && x.kind === t.kind && x.name.trim() === name.trim())) throw new ApiError('같은 이름의 템플릿이 있습니다. 다른 이름을 적어 주세요.')
      Object.assign(t, { name: name.trim() }, body ? { body: structuredClone(body) } : {})
    },
    async removeStudioTemplate(id) { const t = all.find(x => x.id === id); if (!t) throw new ApiError('이미 지웠거나 없는 자료입니다.'); all = all.filter(x => x.id !== id); demoTrash('template', id, t.name, () => { all = [t, ...all] }) },
  }
}
