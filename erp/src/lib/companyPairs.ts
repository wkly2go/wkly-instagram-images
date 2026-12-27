// 효과 버전과 PDF 를 한 카드로 · 파일 바꾸기 (2026-12-27 대표 '효과있는 버전을 넣고 다운은 pdf버전을 다운한다') — 첫 화면 묶음에 넣지 않게 따로 둠
import type { SupabaseClient } from '@supabase/supabase-js'
import { MAX_FILE, docPath, type CompanyDoc } from './companyRules.ts'

const PAIR_EXT = /\.(web\.zip|pdf)$/i
/** 짝을 짓는 이름 — '포트폴리오 (누끼, 효과).web.zip' 과 '포트폴리오 (누끼).pdf' 가 같아진다 */
const pairName = (file: string) => file.normalize('NFC').replace(PAIR_EXT, '').replace(/,?\s*효과(?=\)|$)/, '').trim()
/** 새로 올린 효과 버전이나 PDF 의 짝 (이미 짝이 있는 것 · 관리자만 · 다른 회사는 빼고). 둘 이상이면 짐작하지 않는다 */
export function pairFor(doc: CompanyDoc, docs: CompanyDoc[]): CompanyDoc | null {
  if (doc.admin_only || !PAIR_EXT.test(doc.file_name)) return null
  const web = /\.web\.zip$/i.test(doc.file_name), taken = new Set(docs.map(d => d.pdf_doc_id).filter(Boolean))
  const got = docs.filter(d => d.id !== doc.id && !d.admin_only && d.company === doc.company && PAIR_EXT.test(d.file_name) && /\.web\.zip$/i.test(d.file_name) !== web
    && !d.pdf_doc_id && !taken.has(d.id) && pairName(d.file_name) === pairName(doc.file_name))
  return got.length === 1 ? got[0] : null
}
/** 카드로 보일 자료 — 효과 버전의 짝 PDF 는 그 카드의 '내려받기'로 들어가니 따로 보이지 않는다 (2026-12-27 대표 '다운은 pdf버전을') */
export function docsShown(docs: CompanyDoc[]): CompanyDoc[] {
  const inside = new Set(docs.map(d => d.pdf_doc_id).filter(Boolean))
  return docs.filter(d => !inside.has(d.id))
}
/** 내려받을 파일 — 짝 PDF 가 있으면 그것 */
export const docToDownload = (doc: CompanyDoc, docs: CompanyDoc[]): CompanyDoc => docs.find(d => d.id === doc.pdf_doc_id) ?? doc
/** '파일 바꾸기'는 같은 형식끼리만 (공유 링크와 카드가 그대로 이어지게) */
export const sameKindFile = (a: string, b: string) => { const x = (n: string) => (/\.web\.zip$/i.test(n) ? 'web' : n.split('.').pop()!.toLowerCase()); return x(a) === x(b) }

/** 올린 뒤 이름이 맞는 짝이 있으면 저절로 한 카드로. 못 지어도 올린 자료는 그대로 두고 '고치기'에서 고른다 */
export async function pairUp(sb: SupabaseClient, made: CompanyDoc): Promise<void> {
  const mate = pairFor(made, ((await sb.from('company_docs').select('*').eq('company', made.company)).data as CompanyDoc[] | null) ?? [])
  if (!mate) return
  const [web, pdf] = /\.web\.zip$/i.test(made.file_name) ? [made, mate] : [mate, made]
  await sb.from('company_docs').update({ pdf_doc_id: pdf.id }).eq('id', web.id)
}

/** 새 파일을 올리고 줄을 바꾼 뒤에야 예전 보관함 파일을 지운다. 드라이브의 예전 파일은 남긴다 */
export async function swapFile(sb: SupabaseClient, doc: CompanyDoc, file: File, toDrive: (id: string, file: File, v: CompanyDoc) => Promise<void>): Promise<{ drive: boolean | 'skip' }> {
  if (file.size > MAX_FILE) throw new Error('파일 하나는 50MB 까지 올릴 수 있습니다.')
  if (!sameKindFile(doc.file_name, file.name)) throw new Error('같은 형식의 파일로만 바꿀 수 있습니다.')
  const bucket = sb.storage.from('company-files'), path = docPath(doc.admin_only, file.name)
  const up = await bucket.upload(path, file, { contentType: file.type || 'application/octet-stream', upsert: false })
  if (up.error) throw new Error(up.error.message)
  const r = await sb.from('company_docs').update({ file_path: path, file_name: file.name, file_size: file.size, mime: file.type || '', drive_file_id: null, drive_url: null, updated_at: new Date().toISOString() }).eq('id', doc.id).select('id')
  if (r.error || !r.data?.length) { await bucket.remove([path]).catch(() => undefined); throw new Error(r.error?.message ?? '올린 사람이나 관리자만 바꿀 수 있습니다.') }
  await bucket.remove([doc.file_path]).catch(() => undefined)
  return { drive: doc.admin_only ? 'skip' : await toDrive(doc.id, file, doc).then(() => true, () => false) }
}
