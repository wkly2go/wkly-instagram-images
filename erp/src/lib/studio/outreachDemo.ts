// 체험 모드의 섭외 예시 — 팝업 · 주소 · 답 모두 지어낸 것. 메일을 보내지 않는다
import { ApiError } from '../api'
import { askMail, talkDays, type Pick as Talk } from '../../../supabase/functions/outreach/rules.ts'
import type { Outreach, OutreachApi, OutreachDesk, PermitMail } from './outreachApi'

const near = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10), ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
const TOUR = 'https://www.instagram.com/theweekly_magazine/', pick = (word: string, volume: number, rank: number): Talk => ({ word, volume, rank, of: 16, talk: rank <= 10 })
const row = (n: number, title: string, venue: string, end: number, x: Partial<Outreach>): Outreach => {
  const starts = near(-6), ends = near(end)
  return { popup_id: `demo-out-${n}`, stage: '보낼 준비', email: `press@example${n}.com`, email_url: 'https://example.com/contact', asks: x.pick?.talk === false ? ['image'] : ['image', 'interview'], visit_on: null, pick: null, by_hand: !x.tour, image: '', interview: '', visit: '', quotes: {}, credit: '', reply_from: '', needs: '', note: '', stopped: false, hold_until: null, after_on: null, tour: null, send_at: null, sent_at: null, replied_at: null, title, venue, starts, ends, permit: '요청 전', instagram: 'https://www.instagram.com/example/',
    ...(x.stage === '주소 찾기' || x.stage === '주소 없음' ? { subject: '', body: '' } : askMail({ doc: { title, venue, start: starts, end: ends }, home: 'https://www.thewklyn.com/schedule', tour: x.tour ?? undefined, talk: x.pick?.talk ?? true, days: talkDays(near(0), x.pick?.rank ?? 1) })), ...x }
}
export function createDemoOutreachApi(): OutreachApi {
  const desk: OutreachDesk = { read: true, admin: true, can: true, next: `${near([1, 2, 3, 4, 5].find(n => ![0, 6].includes(new Date(near(n)).getUTCDay()))!)}T01:00:00Z`, today: 0, last: { at: ago(0.2), error: '', home: 2, found: { added: 3, dropped: ['예시 과자 가게 팝업: 기간을 한 곳에서만 확인했습니다'] } } }
  const sent = { permit: '요청함', sent_at: ago(70) }
  const rows: Outreach[] = [
    row(1, '예시 조명 가게 겨울 팝업', '예시 전시장 1층', 12, { tour: TOUR, pick: pick('예시조명팝업', 5200, 3) }),
    row(2, '예시 문구점 팝업 @성수', '예시홀', 18, { tour: TOUR, pick: pick('예시문구팝업', 90, 14), note: '팝업순례에 올린 곳입니다. 확인하고 배포하면 요청 메일이 나갑니다' }),
    row(3, '예시 찻집 팝업', '예시몰 지하 1층', 9, { ...sent, stage: '답 기다림' }),
    row(4, '예시 향수 공방 팝업', '예시 창고', 21, { ...sent, stage: '답 옴', permit: '허락', image: '허락', interview: '허락', visit: '허락', reply_from: '메일', replied_at: ago(20), credit: '사진 제공: 예시 향수 공방', note: '이미지와 인터뷰, 촬영을 모두 허락했습니다', quotes: { image: '보내 주신 용도로 이미지를 쓰셔도 됩니다.', interview: '서면 인터뷰 질문지를 보내 주세요.', visit: '평일 낮에 오시면 촬영하실 수 있습니다.' } }),
    row(5, '예시 인형 가게 팝업', '예시 백화점 5층', 30, { ...sent, stage: '확인 필요', image: '조건', interview: '거절', reply_from: 'DM', replied_at: ago(3), needs: '이미지 사용에 조건을 달았습니다. 조건을 보고 정해 주세요', note: '게시 전에 시안을 보여 달라고 했습니다', quotes: { image: '게시 전에 시안을 보내 주시면 확인해 드리겠습니다.', interview: '인터뷰는 어렵습니다.' } }),
    row(6, '예시 모자 가게 팝업', '예시 거리 3호', 15, { stage: '주소 찾기', email: '', email_url: '', note: '공식 메일 주소를 적어 주세요' }),
    row(7, '예시 과일 가게 팝업', '예시 시장', 11, { stage: '주소 없음', email: '', email_url: '', note: '공식 쪽에서 메일 주소를 확인하지 못했습니다' }),
  ]
  const permits: PermitMail[] = []
  const find = (id: string) => { const r = rows.find(x => x.popup_id === id); if (!r) throw new ApiError('섭외할 팝업을 찾지 못했습니다.'); return r }
  return {
    async outreachDesk() { return structuredClone(desk) },
    async listOutreach() { return structuredClone(rows) },
    async switchOutreach(read) { desk.read = read },
    async findPopups() { throw new ApiError('체험 모드에서는 새 팝업을 찾지 않습니다.') },
    async approveOutreach(seen) { for (const x of seen) Object.assign(find(x.popup_id), { stage: '보낼 차례', send_at: desk.next }); return { n: seen.length, at: desk.next } },
    async permitMails() { return structuredClone(permits) },
    async sendPermitMail(popup, email) {
      const at = permits.findIndex(x => x.popup_id === popup)
      if (at >= 0) permits.splice(at, 1)
      permits.push({ popup_id: popup, stage: '보낼 차례', email, stopped: false, after_on: null, send_at: desk.next, sent_at: null, replied_at: null })
      return desk.next
    },
    async setOutreach(id, to, value = '', ask) {
      const mine = permits.find(x => x.popup_id === id)
      if (mine && to === 'back') { mine.stage = '보낼 준비'; return }
      const r = find(id)
      if (to === 'email') {
        if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value.trim())) throw new ApiError('메일 주소를 다시 확인해 주세요.')
        Object.assign(r, { email: value.trim().toLowerCase(), email_url: '', stage: '보낼 준비', note: '', ...askMail({ doc: { title: r.title, venue: r.venue, start: r.starts, end: r.ends }, tour: r.tour ?? undefined, talk: r.pick?.talk ?? true, days: talkDays(near(0), r.pick?.rank ?? 1) }) })
      } else if (to === 'hold') r.stage = '보류'
      else if (to === 'back') Object.assign(r, { stage: '보낼 준비', send_at: null })
      else if (to === 'dm') Object.assign(r, { stage: '답 기다림', body: value, subject: '', sent_at: ago(0), permit: '요청함' })
      else if (to === 'again') Object.assign(r, { stage: r.email ? '보낼 준비' : '주소 찾기', note: '' })
      else if (to === 'sent') Object.assign(r, { stage: value === '보냄' ? '답 기다림' : '보낼 준비', needs: '' })
      else if (to === 'answer') { r[ask!] = value as Outreach['image']; if (ask === 'image' && value) r.permit = value === '거절' ? '거절' : value === '허락' ? '허락' : r.permit; Object.assign(r, { stage: '답 옴', needs: '', replied_at: r.replied_at ?? ago(0) }) }
      else Object.assign(r, { needs: '', stage: r.replied_at ? '답 옴' : r.stage })
    },
  }
}
