// 체험 모드: 메일 보내기 (2026-12-31) — 아무 데도 보내지 않음. 서버 규칙(20261231233000_mail_send.sql)과 같은 결과를 화면에서 보이게
//  제목에 '실패'가 있으면 보내지 못함, '모름'이 있으면 확인 필요(두 번째 확인에서 보냄)로 보여 줌
import type { MailSendApi } from './mailApi'
import { MAIL_FROM, canAttach, fromName, isOwnAddr, parseAddrs, replyGuess, replySubject, sentName, uniqueAddrs, type MailCompany, type MailFile, type MailFileCheck, type MailOut, type SaveMark } from './mailRules'
import type { DocVersion } from './submitDocs'
import type { DriveIndexFile, MailItem } from './types'

export interface MailDemoDeps {
  me: () => string
  /** 주고받은 적 있는 주소 */
  known: () => string[]
  drive: (projectId: string) => Promise<DriveIndexFile[]>
  docs: (projectId: string) => Promise<DocVersion[]>
  company: () => Promise<{ id: string; title: string; file_name: string; file_size: number; mime: string; created_at: string; admin_only: boolean }[]>
  mails: () => Promise<MailItem[]>
  projectIds: () => string[]
  admin: () => boolean
  nameOf: (id: string) => string
  /** 보낸 뒤 정리 (files 는 회사 밖으로 보낸 첨부) */
  sent: (mail: MailItem, files: MailFile[]) => void
}

export function createMailDemo(d: MailDemoDeps): MailSendApi {
  let rows: MailOut[] = []
  const signs = new Map<string, string>()
  const looks = new Map<string, number>()
  /** 마지막으로 저장한 창과 차례 (서버의 save_win · save_seq) */
  const marks = new Map<string, SaveMark>()
  const at = (min = 0) => new Date(Date.now() - min * 60_000).toISOString()
  let seeded = false
  // 손볼 메일이 어떻게 보이는지 한 건씩 (지어낸 이름)
  const seed = () => {
    if (seeded || !d.projectIds().length) return
    seeded = true
    const base = { author_id: d.me(), project_id: d.projectIds()[0], client_id: null, company: 'AR' as MailCompany, to_addrs: ['minji@objetlab.example'], cc_addrs: [], bcc_addrs: [], body: '안녕하세요.\n확인 부탁드립니다.', sign: '', files: [], reply_mail: null, rev: 1, gmail_id: null, gmail_thread: null, sent_at: null }
    rows = [
      { ...base, id: 'demo-out-1', subject: '[시험] 철수 일정 확인 부탁드립니다', status: '확인 필요', error: null, asked_at: at(12), created_at: at(20), updated_at: at(12) },
      { ...base, id: 'demo-out-2', subject: '[시험] 도면 보내드립니다', status: '보내지 못함', error: '첨부 파일이 바뀌었습니다. 다시 붙여 주세요.', asked_at: at(60), created_at: at(70), updated_at: at(60) },
    ]
  }
  const own = (id: string) => rows.find(r => r.id === id && r.author_id === d.me())
  const check = async (projectId: string | null, files: { src: string; id: string }[]): Promise<MailFileCheck[]> => {
    const [drive, docs, company] = await Promise.all([projectId ? d.drive(projectId) : [], projectId ? d.docs(projectId) : [], d.company()])
    return files.map(f => {
      const none: MailFileCheck = { id: f.id, name: '', size: null, mime: null, modified_at: null, ok: false, warns: [] }
      if (f.src === 'company') {
        const c = company.find(x => x.id === f.id && !x.admin_only)
        return c ? { id: c.id, name: c.file_name, size: c.file_size, mime: c.mime || 'application/pdf', modified_at: c.created_at, ok: true, warns: [] } : none
      }
      const doc = docs.filter(x => x.drive_id === f.id).sort((a, b) => Number(b.is_latest) - Number(a.is_latest))[0]
      const g = drive.find(x => x.id === f.id)
      if (!g && !doc) return none
      const name = (g?.name ?? doc?.file_name ?? doc?.title ?? '').normalize('NFC')
      const path = g?.path?.normalize('NFC') ?? ''
      const warns = [
        (doc ? (doc.kind === '견적서' || doc.kind === '제안서') && doc.status !== '확정' : /견적|제안서|입찰/.test(name) && !/요청|공고|실행|원가|정산/.test(name) && !/업체|참고/.test(path)) && '대표 확인 전',
        doc && !doc.is_latest && '지난 차수',
        /원가|실행|발주(?!처)|내부\s*(검토|용)|정산|급여|노무|이윤|마진|소득|매입|하도급/.test(`${path}/${name}`) && '내부용으로 보임',
        /업체|참고/.test(path) && '업체 자료로 보임',
      ].filter((w): w is string => !!w)
      return { id: f.id, name, size: g?.size ?? 420_000, mime: g?.mime_type ?? 'application/pdf', modified_at: g?.modified_at ?? doc!.created_at, ok: canAttach(g?.mime_type ?? null), warns }
    })
  }
  /** 본인 것, 보내기를 누른 뒤의 것은 관리자도 (서버 mail_outbox_read) */
  const seen = (r: MailOut) => r.author_id === d.me() || (r.status !== '작성 중' && d.admin())
  const all = (r: MailOut) => [...r.to_addrs, ...r.cc_addrs, ...r.bcc_addrs]
  const finish = async (r: MailOut) => {
    const old = r.reply_mail ? (await d.mails()).find(m => m.id === r.reply_mail) : undefined
    Object.assign(r, { status: '보냄', error: null, sent_at: at(), gmail_id: `demo-${r.id}`, gmail_thread: old?.thread_id ?? `demo-${r.id}` })
    d.sent({ id: r.gmail_id!, thread_id: r.gmail_thread!, from_name: fromName(r.company, { name: d.nameOf(r.author_id) }), from_addr: MAIL_FROM, to_addr: r.to_addrs[0], subject: r.subject, snippet: r.body.replace(/\s+/g, ' ').trim().slice(0, 200), sent_at: r.sent_at, labels: ['SENT'],
      has_attachment: r.files.length > 0, attachments: r.files.map(sentName), project_ids: r.project_id ? [r.project_id] : [], client_id: r.client_id, link_how: 'person', link_why: null },
      all(r).some(a => !isOwnAddr(a)) ? r.files : [])
  }
  const wait = (ms: number) => new Promise(r => setTimeout(r, ms))
  return {
    async listMailDrafts() {
      seed()
      return structuredClone(rows.filter(r => r.author_id === d.me() && (r.status === '작성 중' || r.status === '보내지 못함')).sort((a, b) => b.updated_at.localeCompare(a.updated_at)))
    },
    async listMailOutbox(of) {
      seed()
      return structuredClone(rows.filter(r => (of === 'mine' ? r.author_id === d.me() && r.status !== '보내지 못함' : 'projectId' in of ? r.project_id === of.projectId : r.client_id === of.clientId) && seen(r) && ['확인 필요', '보내지 못함', '보내는 중'].includes(r.status)))
    },
    async getMailDraft(id) {
      seed()
      return structuredClone(rows.find(r => r.id === id && seen(r)) ?? null)
    },
    async saveMailDraft(id, rev, p, mark) {
      const old = own(id)
      if (rev && !old) throw new Error('메일을 찾지 못했습니다. 지워졌을 수 있습니다.')
      if (old && !['작성 중', '보내지 못함'].includes(old.status)) throw new Error('이미 보냈거나 보내는 중인 메일이라 고칠 수 없습니다.')
      if (!old && rows.filter(r => r.author_id === d.me() && ['작성 중', '보내지 못함'].includes(r.status)).length >= 30) throw new Error('임시 저장은 30통까지입니다. 안 쓰는 것을 지워 주세요.')
      const last = marks.get(id)
      if (old && old.rev !== rev && !(last?.win === mark.win && mark.seq > last.seq)) throw new Error('다른 창에서 고친 메일입니다. 다시 열어 주세요.')
      const [to_addrs, cc_addrs, bcc_addrs] = uniqueAddrs(...[p.to_addrs, p.cc_addrs, p.bcc_addrs].map(l => parseAddrs(l.join(',')).list.map(x => x.addr)))
      const next = { ...p, to_addrs, cc_addrs, bcc_addrs, status: '작성 중' as const, error: null, updated_at: at() }
      marks.set(id, mark)
      if (old) return Object.assign(old, next, { rev: old.rev + 1 }) && { id: old.id, rev: old.rev }
      const row: MailOut = { ...next, id, author_id: d.me(), rev: 1, asked_at: null, sent_at: null, gmail_id: null, gmail_thread: null, created_at: at() }
      rows.push(row)
      return { id: row.id, rev: 1 }
    },
    async dropMailDraft(id) {
      const r = own(id)
      if (!r) throw new Error('메일을 찾지 못했습니다. 지워졌을 수 있습니다.')
      if (!['작성 중', '보내지 못함'].includes(r.status)) throw new Error('보낸 메일은 지울 수 없습니다.')
      rows = rows.filter(x => x !== r)
    },
    checkMailFiles: check,
    async mailKnown(addrs) {
      const k = new Set([...d.known().map(a => a.trim().toLowerCase()), ...rows.filter(r => r.status === '보냄').flatMap(r => [...r.to_addrs, ...r.cc_addrs])])
      return addrs.filter(a => k.has(a) || isOwnAddr(a))
    },
    async sendMail(id, rev, saw) {
      const r = own(id)
      if (!r) return { status: 'unknown', error: '메일을 찾지 못했습니다.' }
      if (r.status === '보냄') return { status: 'sent' }
      if (!['작성 중', '보내지 못함'].includes(r.status)) return { status: 'unknown', error: '이미 보냈거나 보내는 중인 메일입니다.' }
      if (r.rev !== rev) return { status: 'rejected', error: '다른 창에서 고친 메일입니다. 다시 열어 주세요.' }
      const cs = await check(r.project_id, r.files)
      if (r.files.some(f => !cs.some(c => c.id === f.id && c.ok && c.modified_at === f.modified_at && c.name === f.name))) return { status: 'rejected', error: '첨부 파일이 바뀌었거나 이 프로젝트의 파일이 아닙니다. 빼고 다시 붙여 주세요.' }
      const need = cs.flatMap(c => (c.warns ?? []).map(w => `${c.id}|${w}`))
      if (all(r).some(a => !isOwnAddr(a)) && need.some(k => !saw.includes(k))) return { status: 'rejected', error: '첨부 파일을 다시 확인해 주세요.' }
      const to = all(r).sort().join()
      if (rows.some(x => x !== r && x.author_id === r.author_id && ['보내는 중', '보냄', '확인 필요'].includes(x.status) && Date.parse(x.asked_at ?? '') > Date.now() - 600_000 && x.subject === r.subject && x.body === r.body && all(x).sort().join() === to)) return { status: 'rejected', error: '방금 같은 메일을 보냈습니다.' }
      Object.assign(r, { status: '보내는 중', asked_at: at(), updated_at: at() })
      await wait(900)
      if (/실패/.test(r.subject)) {
        Object.assign(r, { status: '보내지 못함', error: '받는 사람 주소를 지메일이 받지 않았습니다.' })
        return { status: 'rejected', error: r.error! }
      }
      if (/모름/.test(r.subject)) {
        Object.assign(r, { status: '확인 필요' })
        return { status: 'unknown' }
      }
      await finish(r)
      return { status: 'sent' }
    },
    async checkSentMail(id) {
      const r = rows.find(x => x.id === id && seen(x))
      await wait(500)
      if (!r || r.status === '보냄') return { status: r ? 'sent' : 'unknown' }
      const n = (looks.get(id) ?? 0) + 1
      looks.set(id, n)
      if (n < 2) return { status: 'unknown', error: '아직 확인 중입니다. 잠시 뒤 다시 눌러 주세요.' }
      await finish(r)
      return { status: 'sent' }
    },
    async mailReplyTo(mailId) {
      await wait(400)
      const m = (await d.mails()).find(x => x.id === mailId)
      if (!m) throw new Error('답장할 메일을 찾지 못했습니다.')
      return { to: replyGuess(m), cc: ['studio@objetlab.example'], subject: replySubject(m.subject) }
    },
    async getMailSigns() {
      return Object.fromEntries((['AR', 'TW'] as const).flatMap(c => { const b = signs.get(`${d.me()} ${c}`); return b == null ? [] : [[c, b]] }))
    },
    async saveMailSign(company, body) {
      signs.set(`${d.me()} ${company}`, body)
    },
    async recentMailFiles(projectId) {
      return (await d.drive(projectId)).filter(f => f.mime_type !== 'application/vnd.google-apps.folder' && canAttach(f.mime_type) && !/^(image|video)\//.test(f.mime_type ?? '')).slice(0, 40)
    },
  }
}
