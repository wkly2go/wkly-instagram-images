// 체험 모드의 팀 투표 — 서버 함수(poll_*)와 같은 기준으로 메모리에서만
import { ApiError, type Api } from './api'
import type { Poll, PollCast, PollOption } from './polls'

type Me = () => { id: string; admin: boolean; eligible: number }
type PollApi = Pick<Api, 'currentPoll' | 'votePoll' | 'savePollOption' | 'hidePollOption' | 'savePoll' | 'openPoll' | 'closePoll'>

export function createDemoPoll(me: Me): PollApi {
  const names: [string, string, string][] = [
    ['콕이', 'KOKI', '핀을 콕 찍고, 갈 만한 팝업을 콕 집어 주는 친구'], ['두리', 'DURI', '큰 눈으로 새로운 곳을 두리번거리는 친구'], ['위콕', 'WEKOK', '위클리와 콕을 합친 이름'],
    ['마실이', 'MASIL', '동네 마실 가듯 팝업을 보러 다니는 친구'], ['금토리', 'GEUMTORI', '금요일과 토요일을 기다리는 친구'],
  ]
  const cast: PollCast[] = [
    { name: '핑크 핀', motif: '지도 핀', note: '갈 곳을 짚어 주는 길잡이', image: '/poll/cast-1.webp', voting: true },
    { name: '담이', motif: '쇼핑백', note: '뭐든 담아 오는 수집가', image: '/poll/cast-2.webp' },
    { name: '톡이', motif: '말풍선', note: '소문을 톡 터뜨리는 소식통', image: '/poll/cast-3.webp' },
    { name: '뿅이', motif: '팝업 상자', note: '뿅 나타나는 분위기 메이커', image: '/poll/cast-4.webp' },
    { name: '착이', motif: '차양 가게', note: '공간을 착 펼치는 사장님', image: '/poll/cast-5.webp' },
    { name: '척이', motif: '대기표', note: '표를 척 꺼내는 눈치왕', image: '/poll/cast-6.webp' },
  ]
  const poll = { id: 'poll-1', title: '핑크 핀 이름 정하기', description: '더위클리 캐릭터 가족의 주인공, 핑크 핀에게 어울리는 이름을 골라 주세요.' as string | null, image: '/poll/cast-1.webp' as string | null, status: '준비' as Poll['status'], closes_at: null as string | null, max_choices: 3, max_adds: 2 }
  const options: (Omit<PollOption, 'mine' | 'votes'> & { by: string | null })[] = names.map(([name, name_en, note], i) => ({ id: `po-${i + 1}`, name, name_en, note, image: null, hidden: false, by: null }))
  const votes = new Map<string, string[]>()
  const status = () => (poll.status === '진행' && Date.parse(poll.closes_at!) <= Date.now() ? '마감' : poll.status)
  const visible = (id: string) => options.some(o => o.id === id && !o.hidden)
  const admin = () => { if (!me().admin) throw new ApiError('관리자만 할 수 있습니다.') }

  return {
    async currentPoll(light) {
      const self = me()
      if (poll.status === '준비' && !self.admin) return null
      const mine = (votes.get(self.id) ?? []).filter(visible)
      const show = status() === '마감' || mine.length > 0
      const all = [...votes.values()]
      return {
        ...poll, status: status(), image: light ? null : poll.image, cast: light ? [] : cast, my_votes: mine, eligible: self.eligible,
        voters: all.filter(v => v.some(visible)).length,
        options: light ? [] : options.filter(o => self.admin || !o.hidden).map(({ by, ...o }) => ({ ...o, mine: by === self.id, votes: show ? all.filter(v => v.includes(o.id)).length : null })),
      }
    },
    async votePoll(_id, ids) {
      if (status() !== '진행') throw new ApiError('지금은 투표할 수 없습니다. 투표가 끝났는지 확인해 주세요.')
      if (ids.length < 1 || ids.length > poll.max_choices) throw new ApiError(`1개부터 ${poll.max_choices}개까지 고를 수 있습니다.`)
      votes.set(me().id, [...ids])
    },
    async savePollOption(_id, o) {
      const self = me()
      const name = o.name.trim()
      if (status() === '마감' || (poll.status === '준비' && !self.admin)) throw new ApiError('지금은 후보를 바꿀 수 없습니다.')
      if (!name || name.length > 20) throw new ApiError('이름은 1자부터 20자까지 적어 주세요.')
      if (options.some(x => !x.hidden && x.id !== o.id && x.name.toLowerCase() === name.toLowerCase())) throw new ApiError('이미 있는 이름입니다.')
      const values = { name, name_en: o.name_en.trim() || null, note: o.note.trim() || null, image: self.admin ? o.image : null }
      const old = o.id ? options.find(x => x.id === o.id) : undefined
      if (old) {
        if (!self.admin || poll.status !== '준비') throw new ApiError('투표를 연 뒤에는 후보를 고칠 수 없습니다.')
        Object.assign(old, values)
        return
      }
      if (!self.admin && options.filter(x => x.by === self.id).length >= poll.max_adds) throw new ApiError(`후보는 한 사람이 ${poll.max_adds}개까지 낼 수 있습니다.`)
      options.push({ id: `po-${options.length + 1}`, ...values, hidden: false, by: self.id })
    },
    async hidePollOption(id, hidden) {
      admin()
      const o = options.find(x => x.id === id)
      if (o) o.hidden = hidden
    },
    async savePoll(p) {
      admin()
      Object.assign(poll, { title: p.title.trim(), description: p.description?.trim() || null, image: p.image }, poll.status === '준비' ? { max_choices: p.max_choices } : {})
    },
    async openPoll(_id, date) {
      admin()
      const at = Date.parse(`${date}T18:00:00+09:00`)
      if (!(at > Date.now())) throw new ApiError('마감일은 앞으로 올 날짜로 골라 주세요.')
      Object.assign(poll, { status: '진행', closes_at: new Date(at).toISOString() })
    },
    async closePoll() {
      admin()
      Object.assign(poll, { status: '마감', closes_at: new Date().toISOString() })
    },
  }
}
