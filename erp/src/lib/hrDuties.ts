// 인원에 따라 달라지는 노무 의무와 법정 교육 (2027-01-02 대표 '5인 미만 회사의 필수 법적 교육 … 5인 이상으로 되면 자동으로 적용해')
//  조문은 2027-01-02 국가법령정보센터에서 직접 읽은 것만. 근로기준법은 시행령 별표 1(4명 이하에 적용하는 규정 · 2026-12-07 개정)과 견줌
//  법이 바뀌면 이 파일 한 곳만 고친다. 노무사 자문을 대신하지 않는다
export type DutyGroup = '교육' | '근로조건' | '서류'
export interface Firm { company: string; extra: number; office_only: boolean; builder: boolean; pension: boolean; together: boolean }
export interface Duty {
  key: string; group: DutyGroup; title: string
  /** 몇 명부터 */ from: number
  /** 교육: 얼마마다 */ every?: '해마다' | '반기마다' | '그때마다'
  /** 그 회사 사정에 따라 빠지거나 생김 */ when?: (f: Firm) => boolean
  how: (n: number, f: Firm) => string
  law: string
}
const same = (s: string) => () => s
export const DUTIES: Duty[] = [
  { key: 'harassment', group: '교육', title: '직장 내 성희롱 예방 교육', from: 1, every: '해마다', how: n => n < 10 ? '대표와 직원 모두. 10명 미만이면 교육 자료를 게시하거나 나눠 주는 방법으로 할 수 있습니다.' : '대표와 직원 모두. 자료를 나눠 주는 것만으로는 안 되고, 전달됐는지 확인되는 교육이어야 합니다.', law: '남녀고용평등법 제13조 · 시행령 제3조' },
  { key: 'disability', group: '교육', title: '직장 내 장애인 인식개선 교육', from: 1, every: '해마다', how: n => n < 50 ? '대표와 직원 모두. 50명 미만이면 고용노동부가 보급한 자료를 나눠 주거나 메일로 보내도 됩니다. 기록은 3년 보관합니다.' : '대표와 직원 모두 1시간 이상. 기록은 3년 보관합니다.', law: '장애인고용법 제5조의2 · 시행령 제5조의2' },
  { key: 'privacy', group: '교육', title: '개인정보 보호 교육', from: 1, every: '해마다', how: same('고객이나 직원의 개인정보를 다루는 사람. 법은 정기적으로 하도록 정했고, 횟수는 한 해 한 번으로 잡았습니다.'), law: '개인정보 보호법 제28조' },
  { key: 'pension', group: '교육', title: '퇴직연금 가입자 교육', from: 1, every: '해마다', when: f => f.pension, how: same('퇴직연금을 도입한 회사만. 연금 회사에 맡길 수 있습니다.'), law: '퇴직급여법 제32조' },
  { key: 'safety_special', group: '교육', title: '위험 작업 특별 안전교육', from: 1, every: '그때마다', when: f => !f.office_only, how: same('법에서 정한 위험한 작업을 맡기기 전에 합니다. 5명 미만이어도 해야 합니다.'), law: '산업안전보건법 제29조 제3항 · 시행령 별표 1' },
  { key: 'safety', group: '교육', title: '정기 안전보건 교육', from: 5, every: '반기마다', when: f => !f.office_only, how: same('사무직 6시간, 그 밖의 직원 12시간 이상. 업종에 따라 빠질 수 있어 노무사나 고용노동부에 확인합니다.'), law: '산업안전보건법 제29조 · 시행규칙 별표 4' },
  { key: 'safety_new', group: '교육', title: '채용할 때 안전보건 교육', from: 5, every: '그때마다', when: f => !f.office_only, how: same('새로 뽑은 직원 8시간 이상. 계약이 1개월 이하이면 4시간, 1주일 이하이면 1시간입니다.'), law: '산업안전보건법 제29조 제2항 · 시행규칙 별표 4' },
  { key: 'builder_basic', group: '교육', title: '건설 일용직 기초 안전교육', from: 5, every: '그때마다', when: f => f.builder && !f.office_only, how: same('건설 일용직을 쓰기 전에 이수증을 확인합니다. 이미 받은 사람은 다시 받지 않아도 됩니다.'), law: '산업안전보건법 제31조' },

  { key: 'contract', group: '서류', title: '근로계약서를 써서 한 부 주기', from: 1, how: same('임금, 근로시간, 휴일, 연차를 적습니다. 내용이 바뀌면 다시 씁니다.'), law: '근로기준법 제17조' },
  { key: 'payslip', group: '서류', title: '임금명세서 주기', from: 1, how: same('줄 때마다 항목, 계산 방법, 공제를 적습니다. 급여명세서 탭에서 보냅니다.'), law: '근로기준법 제48조 · 시행령 제27조의2' },
  { key: 'keep', group: '서류', title: '직원 명부와 계약 서류 3년 보관', from: 1, how: same('계약서는 퇴직한 날부터, 임금대장은 마지막으로 적은 날부터 셉니다.'), law: '근로기준법 제41조 · 제42조' },
  { key: 'post_law', group: '서류', title: '근로기준법 주요 내용 게시', from: 5, how: same('직원이 자유롭게 볼 수 있는 곳에 둡니다.'), law: '근로기준법 제14조' },
  { key: 'rules', group: '서류', title: '취업규칙 작성과 신고', from: 10, how: same('고용노동부에 신고합니다. 바꿀 때도 같습니다.'), law: '근로기준법 제93조' },

  { key: 'minimum', group: '근로조건', title: '최저임금', from: 1, how: same('2027년 시급 10,700, 월 2,236,300 (주 40시간)'), law: '최저임금법 제6조' },
  { key: 'week_off', group: '근로조건', title: '주휴일과 휴게시간', from: 1, how: same('한 주 15시간 이상이고 정한 날을 모두 나오면 하루 유급. 8시간 일하면 1시간 쉽니다.'), law: '근로기준법 제18조 · 제54조 · 제55조 제1항' },
  { key: 'notice', group: '근로조건', title: '해고는 30일 전에 알리기', from: 1, how: same('알리지 않으면 30일분 통상임금. 일한 지 3개월 미만 등은 예외입니다.'), law: '근로기준법 제26조' },
  { key: 'retire', group: '근로조건', title: '퇴직급여', from: 1, how: same('1년 이상, 한 주 15시간 이상 일한 사람. 퇴직한 뒤 14일 안에 지급합니다.'), law: '퇴직급여법 제4조 · 제9조' },
  { key: 'hours', group: '근로조건', title: '한 주 52시간까지', from: 5, how: same('기본 40시간에 합의한 연장 12시간까지입니다.'), law: '근로기준법 제50조 · 제53조' },
  { key: 'premium', group: '근로조건', title: '연장 · 야간 · 휴일 수당 더 주기', from: 5, how: same('통상임금의 50%를 더합니다. 휴일 8시간을 넘으면 100%입니다.'), law: '근로기준법 제56조' },
  { key: 'holidays', group: '근로조건', title: '공휴일을 유급으로', from: 5, how: same('대체공휴일도 같습니다. 근로자대표와 서면으로 합의하면 다른 날로 바꿀 수 있습니다.'), law: '근로기준법 제55조 제2항' },
  { key: 'annual', group: '근로조건', title: '연차 유급휴가', from: 5, how: same('1년에 15일부터, 첫해는 한 달에 1일입니다.'), law: '근로기준법 제60조' },
  { key: 'dismiss', group: '근로조건', title: '해고는 정당한 이유와 서면으로', from: 5, how: same('이유와 시기를 적어 줍니다. 징계와 감봉도 정당한 이유가 있어야 합니다.'), law: '근로기준법 제23조 · 제27조' },
  { key: 'bullying', group: '근로조건', title: '직장 내 괴롭힘 조사와 조치', from: 5, how: same('신고를 받으면 바로 조사하고, 신고한 사람에게 불이익을 주지 않습니다.'), law: '근로기준법 제76조의2 · 제76조의3' },
]
export interface DutyView { d: Duty; on: boolean; how: string }
/** 그 인원에서 지켜야 하는 것(on)과 앞으로 켜질 것. 회사 사정으로 해당 없는 것은 뺌 */
export const dutiesFor = (n: number, f: Firm): DutyView[] => DUTIES.filter(d => !d.when || d.when(f)).map(d => ({ d, on: n >= d.from, how: d.how(Math.max(n, d.from), f) }))

export interface Training { id: string; company: string; duty: string; done_on: string; how: string; people: string }
/** 이번 기간(해 · 반기)의 시작일. '그때마다'는 기간이 없음 */
export const periodStart = (every: Duty['every'], today: string): string | null => every === '해마다' ? `${today.slice(0, 4)}-01-01` : every === '반기마다' ? `${today.slice(0, 4)}-${today.slice(5, 7) < '07' ? '01' : '07'}-01` : null
export const doneThisTime = (v: DutyView, company: string, list: readonly Training[], today: string): Training | null => {
  const from = periodStart(v.d.every, today)
  return from ? list.filter(t => t.company === company && t.duty === v.d.key && t.done_on >= from && t.done_on <= today).sort((a, b) => b.done_on.localeCompare(a.done_on))[0] ?? null : null
}
/** 이번 기간에 아직 안 한 교육 */
export const undone = (n: number, f: Firm, list: readonly Training[], today: string) => n < 1 ? [] : dutiesFor(n, f).filter(v => v.on && periodStart(v.d.every, today) && !doneThisTime(v, f.company, list, today))

/** 직원 수: 그 회사에 적힌 사람(대표 · AI 제외) + 인턴 + 따로 적은 사람 */
export function headcount(firm: Firm, people: readonly { id: string; role: string; active: boolean; is_agent: boolean; title: string | null }[], companyOf: (id: string) => string | null | undefined): number {
  return people.filter(p => !p.is_agent && p.role !== 'admin' && (p.active || !!p.title?.includes('인턴')) && companyOf(p.id) === firm.company).length + firm.extra
}
