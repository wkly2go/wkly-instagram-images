// 급여명세서와 서류의 순수 규칙 (시험 tests/hr-desk.test.ts 가 그대로 부름) — 저장과 보내기는 lib/hrDesk.ts
export const HR_COMPANIES = ['아트리어', '더위클리'] as const
export const HR_DOC_KINDS = ['근로계약서', '동의서 · 서약서', '증명서', '신분 · 자격', '교육 기록', '양식 · 검토', '기타'] as const
export interface PayLine { name: string; amount: number; how: string }
export interface PayBody { company: string; month: string; pay_on: string; from_on: string; to_on: string; pays: PayLine[]; cuts: PayLine[]; note: string }
export interface Payslip extends PayBody { id: string; profile_id: string; gross: number; cut: number; net: number; status: '작성 중' | '보냄'; sent_at: string | null; seen_at: string | null; updated_at: string; sent: unknown }
/** 본인이 받은 판 */
export interface MyPayslip extends PayBody { id: string; gross: number; cut: number; net: number; name: string; no: string | null; birthday: string | null; sent_at: string; again: boolean; seen: boolean }

export const sumOf = (l: readonly PayLine[]) => l.reduce((a, x) => a + x.amount, 0)
/** 연장 · 야간 · 휴일 수당은 시간과 계산 방법을 적어야 함 (근로기준법 시행령 제27조의2) */
export const needsHow = (l: PayLine) => /연장|야간|휴일/.test(l.name) && l.amount > 0 && !/[0-9.]+ *시간/.test(l.how)
/** 저장하기 전에 막을 것 · 없으면 null */
export function slipProblem(v: PayBody & { profile_id: string }): string | null {
  if (!v.profile_id) return '받는 사람을 골라 주세요.'
  if (!v.company) return '회사를 골라 주세요.'
  if (!/^\d{4}-\d{2}$/.test(v.month) || !v.pay_on || !v.from_on || !v.to_on) return '급여 달과 날짜를 넣어 주세요.'
  if (v.to_on < v.from_on) return '계산 기간의 끝이 시작보다 빠릅니다.'
  if (!sumOf(v.pays)) return '지급 금액을 넣어 주세요.'
  if ([...v.pays, ...v.cuts].some(l => l.amount > 0 && !l.name.trim())) return '이름이 빈 항목이 있습니다.'
  const how = v.pays.find(needsHow)
  if (how) return `${how.name}에 시간과 계산 방법을 적어 주세요. 예: 통상시급 12,000 × 1.5 × 11시간`
  return sumOf(v.cuts) > sumOf(v.pays) ? '공제가 지급 합계보다 큽니다.' : null
}
const pad = (n: number) => String(n).padStart(2, '0')
/** 그 달 급여의 기본 날짜: 5일부터 다음 달 4일까지, 다음 달 5일 지급 (지금 계약서 기준 · 화면에서 고칠 수 있음) */
export function slipDates(month: string): Pick<PayBody, 'from_on' | 'to_on' | 'pay_on'> {
  const [y, m] = month.split('-').map(Number), next = m === 12 ? `${y + 1}-01` : `${y}-${pad(m + 1)}`
  return { from_on: `${month}-05`, to_on: `${next}-04`, pay_on: `${next}-05` }
}
/** 새로 적을 때: 그 사람의 가장 최근 명세서 항목을 그대로 가져옴. 없으면 빈 항목 */
export function slipFrom(prev: PayBody | null): Pick<PayBody, 'pays' | 'cuts'> {
  const empty = (names: string[]): PayLine[] => names.map(name => ({ name, amount: 0, how: '' }))
  return prev ? { pays: prev.pays.map(l => ({ ...l })), cuts: prev.cuts.map(l => ({ ...l })) } : { pays: empty(['기본급', '식대', '고정연장수당']), cuts: empty(['국민연금', '건강보험', '장기요양보험', '고용보험', '소득세', '지방소득세']) }
}
const won = (n: number) => n.toLocaleString('ko-KR'), day = (s: string) => s.replace(/-/g, '.')
/** 인쇄 · PDF 로 뽑을 글 (lib/printDoc.ts) */
export function slipText(s: MyPayslip): string {
  const cell = (t: string) => t.replace(/\|/g, '/') || ' '
  const table = (head: string, l: PayLine[], total: string, sum: number) => [`| ${head} | 금액 | 계산 방법 |`, ...l.filter(x => x.amount > 0).map(x => `| ${cell(x.name)} | ${won(x.amount)} | ${cell(x.how)} |`), `| **${total}** | **${won(sum)}** |   |`].join('\n')
  return [`| 이름 | ${cell(s.name)} |`, s.no ? `| 사원번호 | ${cell(s.no)} |` : s.birthday ? `| 생년월일 | ${day(s.birthday)} |` : '', `| 계산 기간 | ${day(s.from_on)} ~ ${day(s.to_on)} |`, `| 지급일 | ${day(s.pay_on)} |`, '', table('지급', s.pays, '지급 합계', s.gross), '', table('공제', s.cuts, '공제 합계', s.cut), '', `**실제 받는 금액 ${won(s.net)}**`, s.note ? `\n${s.note}` : ''].filter((x, i, a) => x !== '' || a[i - 1] !== '').join('\n')
}
