// 시급 · 주당 시간 → 최저임금 확인 · 주휴수당 · 한 달 급여 어림 (인터넷 안 씀 · 이름을 넣지 말 것)
//  요율을 바꿀 때는 references/hiring-facts.md 도 함께.
import { pathToFileURL } from 'node:url'

export const MIN_WAGE = { 2027: 10700 }
const RATE = { pension: 0.05, health: 0.03595, care: 0.139, job: 0.01 }
/** 한 달은 365 ÷ 7 ÷ 12 주 */
const WEEKS = 365 / 7 / 12
const down10 = n => Math.floor((n + 1e-6) / 10) * 10

export function wage({ year = 2027, hourly, hoursPerWeek, insured = false }) {
  const min = MIN_WAGE[year]
  if (!min) throw new Error(`${year}년 최저임금이 없습니다. 기준표부터 고쳐 주세요.`)
  if (!(hourly > 0) || !(hoursPerWeek > 0)) throw new Error('시급과 주당 시간을 숫자로 넣어 주세요.')
  if (hoursPerWeek > 40) throw new Error('한 주 40시간을 넘으면 연장근로라 이 계산으로 하지 않습니다.')
  const holidayHours = hoursPerWeek >= 15 ? (hoursPerWeek / 40) * 8 : 0
  // 월 시간은 올림 (40시간이면 209시간 — 고시와 같음)
  const monthHours = Math.ceil((hoursPerWeek + holidayHours) * WEEKS - 1e-9)
  const pay = Math.round(hourly * monthHours)
  const out = {
    최저임금: hourly >= min ? '넘음' : `모자람 (${min.toLocaleString('ko-KR')} 이상이어야 함)`,
    주휴수당: holidayHours ? `한 주 ${Math.round(hourly * holidayHours).toLocaleString('ko-KR')}` : '없음 (한 주 15시간 미만)',
    한달시간: monthHours,
    한달급여: pay.toLocaleString('ko-KR'),
  }
  if (insured) {
    const health = down10(pay * RATE.health)
    const parts = { 국민연금: down10(pay * RATE.pension), 건강보험: health, 장기요양: down10(health * RATE.care), '고용보험(예정 요율)': down10(pay * RATE.job) }
    const sum = Object.values(parts).reduce((a, b) => a + b, 0)
    out.본인공제 = Object.fromEntries(Object.entries(parts).map(([k, v]) => [k, v.toLocaleString('ko-KR')]))
    out.세금빼기전수령 = (pay - sum).toLocaleString('ko-KR')
  }
  out.안내 = '어림 계산입니다. 노무사 · 세무대리인이 확정합니다.'
  return out
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { console.log(JSON.stringify(wage(JSON.parse(process.argv[2] ?? '{}')), null, 2)) } catch (e) { console.error(e.message); process.exit(1) }
}
