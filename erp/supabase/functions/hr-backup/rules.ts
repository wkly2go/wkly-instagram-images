// 인사 백업의 순수 규칙: 폴더 이름 · 파일 이름 · 구글 문서로 만들 글 (시험 tests/hr-backup.test.ts)
export interface Line { name: string; amount: number; how?: string }
export interface Row { key: string; kind: 'doc' | 'pay' | 'edu'; company: string; year: string; at: string; tries: number; data: Record<string, unknown> }
export const PLACE = { doc: '01.근로계약·인사서류', pay: '02.급여명세서', edu: '03.법정교육 기록' } as const
/** 대표 드라이브 맨 위에 생기는 폴더 이름 (사람이 다른 폴더로 옮겨도 번호로 찾음) */
export const rootName = (company: string, year: string) => `#${company === '아트리어' ? 'A' : 'W'}${year} 인사 백업 (인트라넷)`
const clean = (s: string) => s.normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim()
const str = (v: unknown) => (typeof v === 'string' ? v : '')
const day = (iso: string) => new Date(Date.parse(iso) + 9 * 3600_000).toISOString().slice(0, 10)
export const DUTY: Record<string, string> = { harassment: '직장 내 성희롱 예방 교육', disability: '직장 내 장애인 인식개선 교육', privacy: '개인정보 보호 교육', pension: '퇴직연금 가입자 교육', safety_special: '위험 작업 특별 안전교육', safety: '정기 안전보건 교육', safety_new: '채용할 때 안전보건 교육', builder_basic: '건설 일용직 기초 안전교육' }
export function fileName(r: Row): string {
  const d = r.data
  if (r.kind === 'pay') return clean(`${str(d.month)} 급여명세서 - ${str(d.name)} (${day(r.at)} 보냄)`)
  if (r.kind === 'edu') return clean(`${str(d.done_on)} ${DUTY[str(d.duty)] ?? str(d.duty)}`)
  const ext = /\.[A-Za-z0-9]{1,8}$/.exec(str(d.file))?.[0] ?? '', title = clean(str(d.title)), who = clean(str(d.person))
  return `${[clean(str(d.kind)), who, title.toLowerCase().endsWith(ext.toLowerCase()) ? title.slice(0, title.length - ext.length) : title].filter(Boolean).join(' - ').slice(0, 180)}${ext}`
}
const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const won = (n: unknown) => Number(n ?? 0).toLocaleString('ko-KR')
const table = (rows: string[][]) => `<table border="1" cellpadding="6" style="border-collapse:collapse;width:100%">${rows.map(c => `<tr>${c.map(x => `<td>${x}</td>`).join('')}</tr>`).join('')}</table>`
/** 급여명세서 · 교육 기록을 구글 문서로 바꿀 HTML */
export function html(r: Row): string {
  const d = r.data, page = (title: string, body: string) => `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title></head><body><h1>${esc(title)}</h1>${body}</body></html>`
  if (r.kind === 'edu') return page(DUTY[str(d.duty)] ?? str(d.duty), table([['회사', esc(r.company)], ['교육한 날', esc(d.done_on)], ['방법', esc(d.how)], ['받은 사람', esc(d.people)]]))
  const list = (head: string, v: unknown, sum: unknown) => `<h2>${head}</h2>${table([['<b>항목</b>', '<b>금액</b>', '<b>계산 방법</b>'], ...(Array.isArray(v) ? v as Line[] : []).filter(l => l.amount > 0).map(l => [esc(l.name), won(l.amount), esc(l.how)]), ['<b>합계</b>', `<b>${won(sum)}</b>`, '']])}`
  return page(`${str(d.month)} 급여명세서`, table([['회사', esc(d.company)], ['이름', esc(d.name)], ...(d.no ? [['사원번호', esc(d.no)]] : []), ...(d.birthday ? [['생년월일', esc(d.birthday)]] : []), ['계산 기간', `${esc(d.from_on)} ~ ${esc(d.to_on)}`], ['지급일', esc(d.pay_on)], ['보낸 날', day(r.at)]])
    + list('지급', d.pays, d.gross) + list('공제', d.cuts, d.cut) + `<h2>실제 받는 금액 ${won(d.net)}</h2>${d.note ? `<p>${esc(d.note)}</p>` : ''}`)
}
export const SCOPE = 'https://www.googleapis.com/auth/drive.file'
/** 회사 계정은 여러 사람이 함께 쓰므로 받지 않음 */
export const sharedAccount = (email: string) => /@thewklyn\.com$/i.test(email.trim())
