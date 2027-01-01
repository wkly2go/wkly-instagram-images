// 팝업 스케줄 '허락하기' (2027-01-01 대표 '인트라넷에 허락하기 버튼 만들어' · DB popup_permit_mail)
//  먼저 올린 글의 이미지 사후 허락 메일. 누를 수 있는지만 정함. 서버가 같은 조건을 다시 확인한다
import type { PermitMail } from './outreachApi'
import type { Permit } from './popup'

export interface PermitRow { permit: Permit; permit_note: string; links: Record<string, string>; starts: string | null; ends: string | null }
/** ask 누를 수 있음 · wait 나갈 차례 · off 까닭만 보임 · none 물을 일이 없음 */
export type PermitStep = { kind: 'ask' | 'none' } | { kind: 'wait'; at: string | null } | { kind: 'off'; why: string }

export function permitStep(p: PermitRow, m: PermitMail | undefined, today: string): PermitStep {
  if (p.permit !== '요청 전' || !p.links.home) return { kind: 'none' }
  if (m?.stage === '보낼 차례') return { kind: 'wait', at: m.send_at }
  if (!p.ends || p.ends < today) return { kind: 'none' }
  if (p.permit_note.includes('따로 나갑니다')) return { kind: 'off', why: p.permit_note }
  if (p.links.tour || (m && (m.stopped || m.sent_at || m.replied_at || m.after_on || !['주소 찾기', '주소 없음', '보낼 준비'].includes(m.stage)))) return { kind: 'off', why: '섭외 화면에서 요청하고 있습니다.' }
  if (!/[?&]idx=\d+/.test(p.links.home)) return { kind: 'off', why: '올린 글의 주소가 없어 메일을 쓸 수 없습니다.' }
  return { kind: 'ask' }
}
/** 나갈 때: '1월 4일(월) 10시' */
export function sendDay(at: string | null, now = Date.now()): string {
  if (!at || Date.parse(at) <= now + 60_000) return '지금'
  const k = new Date(Date.parse(at) + 9 * 3600_000)
  return `${k.getUTCMonth() + 1}월\u00a0${k.getUTCDate()}일(${'일월화수목금토'[k.getUTCDay()]})\u00a0${k.getUTCHours()}시`
}
