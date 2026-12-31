// 체험 모드의 대표 확인 (2026-12-31) — DB 함수 doc_confirm_request · look · decide 와 같은 규칙을 이 브라우저에서. 자료는 모두 지어낸 것
//  보기 PDF 도 여기서 그림 (실제 파일이 없어도 '열어 보고 승인'을 끝까지 해 볼 수 있게)
import type { Api } from './api'
import { DOC_CONFIRM_KIND, confirmTitle, dueLabel, isDocConfirm, shownAmount, type DocConfirm } from './docConfirm.ts'
import { imagesToPdf, type PdfImage } from './imagePdf.ts'
import type { DocVersion } from './submitDocs'
import type { Approval, ApprovalActivity, NotificationKind, Task } from './types'

interface Deps {
  approvals: () => Approval[]
  tasks: () => Task[]
  projects: () => { id: string; code?: string | null; name: string; division?: string | null }[]
  route: () => string | null
  me: () => string
  admin: () => boolean
  admins: (except: string) => { id: string }[]
  nameOf: (id: string | null) => string
  docs: (projectId: string) => Promise<DocVersion[]>
  setDoc: (id: string, p: Partial<DocVersion>) => void
  notify: (userId: string | null, kind: NotificationKind, title: string, body: string | null, link: string) => void
  log: (approvalId: string, userId: string, kind: ApprovalActivity['kind'], body: string | null) => void
  save: (...tables: string[]) => void
}
type Four = Pick<Api, 'listDocConfirms' | 'requestDocConfirm' | 'lookDocConfirm' | 'decideDocConfirm'>
/** 체험 파일의 '고친 때' — 드라이브가 없으니 만든 때를 그대로 */
const markOf = (d: DocVersion) => d.created_at
const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
const BAD = '권한이 없거나 이미 처리된 항목입니다.'

export function createDocConfirmDemo(d: Deps): Four {
  const pay = (a: Approval) => a.payload as Record<string, unknown>
  const docOf = async (a: Approval) => (await d.docs(str(pay(a).project_id) ?? '')).find(x => x.id === pay(a).document_id) ?? null
  const all = async () => (await Promise.all(d.projects().map(p => d.docs(p.id)))).flat()
  const canSee = (a: Approval) => d.admin() || a.requested_by === d.me() || a.approver_id === d.me()
  const patch = (a: Approval, p: Partial<Approval>) => Object.assign(a, p, { updated_at: new Date().toISOString() })
  return {
    async listDocConfirms(projectId) {
      return d.approvals()
        .filter(a => isDocConfirm(a) && pay(a).project_id === projectId && a.status !== '취소')
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map(a => ({ id: a.id, status: a.status as DocConfirm['status'], document_id: String(pay(a).document_id), due: str(pay(a).due), note: str(pay(a).note), comment: a.decision_comment, requested_by: a.requested_by, approver_id: a.approver_id, decided_by: a.decided_by, decided_at: a.decided_at, created_at: a.created_at }))
    },
    async requestDocConfirm(docId, { due, note, label }) {
      const self = d.me()
      const doc = (await all()).find(x => x.id === docId)
      if (!doc) throw new Error('문서를 찾지 못했습니다.')
      if (doc.status === '확정') throw new Error('이미 확정한 문서입니다.')
      if (doc.status === '폐기') throw new Error('폐기한 차수는 확인을 받을 수 없습니다.')
      const rows = (await d.docs(doc.project_id)).filter(x => x.kind === doc.kind && x.title === doc.title).map(x => x.id)
      const open = d.approvals().filter(a => isDocConfirm(a) && a.status === '대기' && rows.includes(String(pay(a).document_id)))
      const same = open.find(a => pay(a).document_id === docId)
      if (same) {
        if (same.requested_by === self || d.admin()) patch(same, { payload: { ...pay(same), due, note: note || null } })
        d.save('approvals')
        return same.id
      }
      for (const a of open) patch(a, { status: '취소', decision_comment: '새 차수로 다시 올림' })
      const title = confirmTitle(doc.kind, label, doc.title)
      const approver = d.route() === self ? null : d.route()
      const at = new Date().toISOString()
      const row: Approval = {
        id: crypto.randomUUID(), kind: DOC_CONFIRM_KIND, title, content: null, target_id: docId, amount: null, requested_by: self, approver_id: approver, status: '대기', decided_by: null, decided_at: null, decision_comment: null, created_at: at, updated_at: at,
        payload: { document_id: docId, project_id: doc.project_id, doc_kind: doc.kind, title: doc.title, nth_label: label || null, version: doc.version, file_name: doc.file_name ?? null, url: doc.url, drive_id: doc.drive_id, due, note: note || null },
      }
      d.approvals().push(row)
      d.log(row.id, self, '요청', null)
      for (const u of approver ? [{ id: approver }] : d.admins(self)) d.notify(u.id, '승인', `${title} 확인 요청`, [`${d.nameOf(self)} 요청`, due && `마감 ${dueLabel(due)}`].filter(Boolean).join(' · '), `/approvals?id=${row.id}`)
      d.save('approvals')
      return row.id
    },
    async lookDocConfirm(id) {
      const a = d.approvals().find(x => x.id === id && isDocConfirm(x))
      if (!a || !canSee(a)) return null
      const doc = await docOf(a)
      const group = doc ? (await d.docs(doc.project_id)).filter(x => x.kind === doc.kind && x.title === doc.title && x.id !== doc.id) : []
      const project = d.projects().find(p => p.id === pay(a).project_id)
      const last = d.approvals().filter(x => isDocConfirm(x) && x.id !== a.id && x.status === '반려' && (x.target_id === doc?.id || group.some(g => g.id === x.target_id))).sort((x, y) => y.created_at.localeCompare(x.created_at))[0]
      const url = doc ? await demoPdf(doc) : ''
      return {
        approval: a,
        doc: doc && { ...doc, url },
        mark: doc && markOf(doc),
        changed_since_request: false,
        newer: !!doc && group.some(x => x.doc_date > doc.doc_date && x.status !== '폐기'),
        prev: doc ? group.filter(x => x.doc_date < doc.doc_date).sort((x, y) => y.doc_date.localeCompare(x.doc_date)).slice(0, 3).map(({ id: pid, version, doc_date, amount_supply, amount_read, status, url: u, note }) => ({ id: pid, version, doc_date, amount_supply, amount_read, status, url: u, note })) : [],
        last_comment: last?.decision_comment ?? null,
        project: project ? { id: project.id, code: project.code ?? null, name: project.name, division: project.division ?? null } : null,
      }
    },
    async decideDocConfirm(id, ok, comment, seen) {
      const self = d.me()
      const a = d.approvals().find(x => x.id === id && isDocConfirm(x))
      if (!a || (a.status !== '대기' && !(a.status === '승인' && !ok))) throw new Error(BAD)
      if (!d.admin() && (a.approver_id !== self || a.requested_by === self)) throw new Error('권한이 없습니다.')
      const doc = await docOf(a)
      const at = new Date().toISOString()
      if (ok) {
        if (!doc || seen.drive !== doc.drive_id || seen.mark !== markOf(doc)) throw new Error('파일이 바뀌었습니다. 다시 열어 보고 확인해 주세요.')
        if (seen.amount !== shownAmount(doc)) throw new Error('공급가가 바뀌었습니다. 다시 보고 확인해 주세요.')
        d.setDoc(doc.id, { status: '확정', confirmed_at: at })
      } else {
        if (!comment?.trim()) throw new Error('무엇을 고칠지 적어 주세요.')
        if (doc?.status === '확정') d.setDoc(doc.id, { status: '협의중', confirmed_at: null })
        d.tasks().push({
          id: crypto.randomUUID(), project_id: str(pay(a).project_id), title: `[고칠 것] ${a.title}`, assignee_id: a.requested_by, due_date: (str(pay(a).due) ?? at) > at ? kstDay(str(pay(a).due) ?? at) : kstDay(at), status: '할 일', memo: comment.trim(),
          completed_at: null, remind_at: null, reminded_at: null, source_research_id: null, origin_ref: `docfix:${a.id}`, created_by: self, created_at: at, updated_at: at,
        })
      }
      patch(a, { status: ok ? '승인' : '반려', decision_comment: comment?.trim() || null, decided_by: self, decided_at: at })
      d.log(a.id, self, ok ? '승인' : '반려', a.decision_comment)
      d.notify(a.requested_by, '승인', `${a.title} ${ok ? '확인됨' : '고칠 것 있음'}`, a.decision_comment ?? `${d.nameOf(self)}님이 확인했습니다`, `/approvals?id=${a.id}`)
      d.save('approvals', 'tasks')
    },
  }
}
const kstDay = (iso: string) => new Date(Date.parse(iso) + 9 * 3_600_000).toISOString().slice(0, 10)

// ---------- 보기 PDF (세 쪽 · 지어낸 내용) ----------
const made = new Map<string, Promise<string>>()
const demoPdf = (doc: DocVersion): Promise<string> => {
  const key = `${doc.id}|${doc.title}`
  const now = made.get(key) ?? draw(doc).then(b => URL.createObjectURL(new Blob([b as BlobPart], { type: 'application/pdf' })))
  made.set(key, now)
  return now
}
const PAGES: [string, string[]][] = [
  ['개요', ['이 파일은 체험용 보기입니다.', '행사장 조성 · 운영 · 철수 범위를 담았습니다.', '기간 5일 · 운영 인원 4명']],
  ['항목', ['1. 벽체와 바닥 마감', '2. 집기 제작과 설치', '3. 조명과 전기', '4. 현장 운영', '5. 철수와 원상 복구']],
  ['조건', ['부가세 별도', '설치 전날까지 자재 반입', '수량이 바뀌면 다시 협의']],
]
async function draw(doc: DocVersion): Promise<Uint8Array> {
  const w = 1000, h = 1414
  const pages: PdfImage[] = []
  for (const [i, [head, lines]] of PAGES.entries()) {
    const c = document.createElement('canvas')
    c.width = w; c.height = h
    const g = c.getContext('2d')
    if (!g) throw new Error('보기 파일을 그리지 못했습니다.')
    g.fillStyle = 'white'; g.fillRect(0, 0, w, h)
    g.fillStyle = 'black'
    g.font = '700 44px sans-serif'; g.fillText(i ? head : doc.title, 80, 150)
    g.font = '400 28px sans-serif'; g.fillText(i ? doc.title : `${doc.kind} · ${doc.version ?? ''}`, 80, 205)
    g.fillRect(80, 240, w - 160, 3)
    lines.forEach((t, n) => g.fillText(t, 80, 330 + n * 90))
    g.fillText(`${i + 1} / ${PAGES.length}`, w - 160, h - 80)
    const b = await new Promise<Blob | null>(ok => c.toBlob(ok, 'image/jpeg', 0.88))
    if (!b) throw new Error('보기 파일을 만들지 못했습니다.')
    pages.push({ jpeg: new Uint8Array(await b.arrayBuffer()), width: w, height: h })
  }
  return imagesToPdf(pages, doc.title)
}
