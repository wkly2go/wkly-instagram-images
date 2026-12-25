// 백링크 기사 체험 모드 — AI 를 부르지 않고 아무 데도 올리지 않는다. 글과 곳은 모두 지어낸 예시
import { ApiError } from '../api'
import { blocked, inspect, postedUrl, signed, type Fact } from '../../../supabase/functions/backlink-writer/rules.ts'
import type { BacklinkApi, BacklinkArticle, BacklinkOutlet, BacklinkRule, BacklinkState } from './backlinkApi'

const now = () => new Date().toISOString(), ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
const HOME = 'https://www.thewklyn.com'
const outlet = (sort: number, key: BacklinkOutlet['key'], name: string, x: Partial<BacklinkOutlet>): BacklinkOutlet => ({ key, sort, name, region: '국내', lang: 'ko', topic: 'trend', form: '', structure: '', before_post: '', min_len: 1500, max_len: 2500, cadence_days: 30, state: '신청 전', state_at: ago(30), apply_url: 'https://example.com/', apply_note: '', ...x })
const OUTLETS: BacklinkOutlet[] = [
  outlet(1, 'ditoday', '디지털 인사이트', { form: '트렌드 리포트', structure: '현상 요약 → 사례 세 가지 → 공간에 적용된 방식 → 기획자가 볼 점 → 참고할 공간', min_len: 2500, max_len: 3500, apply_url: 'https://ditoday.com/become-insighter', apply_note: '필진 신청. 2주 안에 답이 옵니다.', before_post: '다른 곳에 실은 글도 받는지 신청할 때 확인합니다.' }),
  outlet(2, 'mobiinside', '모비인사이드', { form: '브랜드 사례 분석', structure: '과제 → 공간과 체험의 구성 → 방문객 반응 → 다른 브랜드가 쓸 점 → 참고할 공간', min_len: 2000, max_len: 3000, apply_url: 'https://www.mobiinside.co.kr/editor_apply', apply_note: '에디터 신청.' }),
  outlet(3, 'openads', '오픈애즈', { form: '실무 안내', structure: '자주 생기는 문제 → 준비 다섯 단계 → 점검표 → 참고할 공간', apply_note: '인사이터 신청. 결과 3일, 글 검수 1~3일.', state: '신청함' }),
  outlet(4, 'iboss', '아이보스', { form: '질문과 답', structure: '질문 → 짧은 답 → 현장 사례 두 가지 → 주의할 점 → 참고할 공간', max_len: 2000, apply_url: 'https://i-boss.co.kr/ab-6473', apply_note: '에디터 신청. 마케팅과 직무 정보만 받습니다.' }),
  outlet(5, 'tenmag', '10 Magazine', { region: '해외', lang: 'en', topic: 'area', form: '한국에 있는 외국인을 위한 동네 안내', structure: '한 문단 소개 → 장소 네다섯 곳 → 기간, 가는 법, 예약 → 함께 볼 공간', min_len: 800, max_len: 1000, cadence_days: 60, apply_url: 'https://10mag.com/write-for-us', apply_note: '영어 기고 신청.', before_post: '한국어 번역으로 뜻을 확인합니다.' }),
  outlet(6, 'vocus', 'vocus 方格子', { region: '해외', lang: 'zh-tw', topic: 'area', form: '대만 여행자를 위한 반나절 동선', structure: '결론 → 역과 출구 → 팝업과 상설 공간 → 반나절 동선 → 함께 볼 공간', max_len: 2000, cadence_days: 15, apply_url: 'https://vocus.cc/', apply_note: '가입하면 바로 쓸 수 있습니다.' }),
  outlet(7, 'naver', '네이버 블로그', { topic: 'area', form: '팝업 방문 안내', structure: '기간과 장소 → 볼거리 세 가지 → 예약과 대기 → 주변 공간', min_len: 1000, max_len: 1500, cadence_days: 7, apply_url: 'https://section.blog.naver.com/', apply_note: '회사 블로그를 만들면 바로 쓸 수 있습니다.', before_post: '회사가 쓴 글임이 보여야 합니다. 같은 글을 되풀이해 올리지 않습니다.', state: '활동' }),
  outlet(8, 'nugamag', 'NUGAMAG', { region: '해외', lang: 'ja', topic: 'area', form: '일본 여행자를 위한 동네 안내', structure: '이 동네를 고른 까닭 → 공간과 볼거리 → 예약, 가는 법, 결제 → 근처 공간', max_len: 2000, apply_url: 'https://nugamag.com/editor-application/', apply_note: '에디터 신청.' }),
]
const FACT: Fact = { url: `${HOME}/trend/?bmode=view&idx=1`, title: '[예시] 소원을 적는 화면', text: '[예시] 가나 광장의 화면은 폭 40m다. 방문객은 현장 QR을 휴대폰으로 읽고 이름을 넣은 뒤 소원을 적는다. 다라 백화점은 12월 1일부터 27일까지 5층 정원에 화면을 두었다. 마바 스튜디오는 1층 120㎡ 전시장이다.' }
const EN: Fact = { url: `${HOME}/schedule/?bmode=view&idx=2`, title: '[예시] 겨울 상점 @성수', text: '[Example] Winter Shop opens 11:00 to 20:00 until January 31, 2027.', end: '2027-01-31' }
const KO_BODY = `[예시] 연말 소원벽이 종이에서 화면으로 바뀌고 있다. 방문객이 휴대폰으로 적은 글이 광장과 백화점의 화면에 뜬다.

## 광장의 폭 40m 화면

가나 광장은 폭 40m 화면 앞에 QR을 두었다. 방문객은 앱을 깔지 않고 이름과 소원을 적는다. 화면에 뜨기까지 줄을 서지 않는다.

## 백화점 5층의 정원

다라 백화점은 12월 1일부터 27일까지 5층 정원에 화면을 둔다. 의자를 화면 쪽으로 돌려 놓아 기다리는 자리와 보는 자리를 나누었다.

## 기획자가 볼 점

입력은 각자의 휴대폰에서 하고 결과만 큰 화면에 띄우면 현장 기기가 줄어든다. 세 곳의 화면 크기와 입력 순서는 [더위클리의 소원 화면 비교](${FACT.url})에 정리했다.

## 참고할 공간

마바 스튜디오는 1층 전시장이 120㎡다. 벽 한 면에 화면을 걸고 반대쪽에 입력 자리를 둘 수 있는 폭이다.`
const EN_BODY = `[Example] Seongsu has a cluster of winter pop-ups within a short walk of the subway station.

## Winter Shop

The shop is open from 11:00 to 20:00 until January 31, 2027. The first floor sells goods and the second floor holds a photo area. It is an unforgettable stop.

## Getting there

Leave Seongsu Station by Exit 4 and walk south. Opening hours and the address are on the [Winter Shop page with map](${HOME}/schedule?ln=en&post=2).

## Another space nearby

A gallery on the same street opens its ground floor to visitors on weekdays.`
const EN_KO = `[예시] 성수에는 지하철역에서 걸어갈 만한 거리에 겨울 팝업이 모여 있다.

## 겨울 상점

2027년 1월 31일까지 11시부터 20시까지 연다. 1층은 상품, 2층은 촬영 자리다. 잊을 수 없는 곳이다.

## 가는 법

성수역 4번 출구로 나와 남쪽으로 걷는다. 영업시간과 주소는 지도가 있는 겨울 상점 페이지에 있다.

## 근처의 다른 공간

같은 길의 갤러리가 평일에 1층을 연다.`
const R = (sort: number, part: string, title: string, body: string, how: BacklinkRule['how'], source_name = '더위클리 편집 기준', source_url = ''): BacklinkRule => ({ id: `r${sort}`, sort, part, title, body, how, source_name, source_url, checked_on: '2026-12-25', active: true })
const SPAM = 'https://developers.google.com/search/docs/essentials/spam-policies', LINK = 'https://developers.google.com/search/docs/crawling-indexing/links-crawlable'

export function createDemoBacklinkApi(): BacklinkApi {
  const state: BacklinkState = { on: false, may: true, info: { ran_at: ago(1), stop: null } }, outlets = structuredClone(OUTLETS)
  const measure = (a: Pick<BacklinkArticle, 'outlet' | 'title' | 'body' | 'link_url'>) => inspect({ outlet: { ...outlets.find(o => o.key === a.outlet)!, min_len: 30, max_len: 3500 }, draft: a, facts: [FACT, EN], link: a.link_url })
  const make = (id: string, key: BacklinkArticle['outlet'], x: Partial<BacklinkArticle>): BacklinkArticle => {
    const lang = OUTLETS.find(o => o.key === key)!.lang
    const a: BacklinkArticle = { id, outlet: key, status: '확인 대기', lang, area: '', sources: [FACT], link_url: FACT.url, title: '', body: '', korean: '', checks: [], request: '', error: null, created_by: null, approved_by: null, approved_at: null, posted_url: null, posted_at: null, link_state: null, link_checked_at: null, created_at: ago(5), updated_at: ago(5), ...x }
    return a.body ? { ...a, body: signed(a.body, lang), checks: measure(a) } : a
  }
  const rows: BacklinkArticle[] = [
    make('b1', 'ditoday', { title: '[예시] 소원벽이 화면으로 바뀐 연말 공간 세 곳', body: KO_BODY }),
    make('b2', 'tenmag', { status: '고칠 것', title: '[Example] Winter Pop-Ups Near Seongsu Station', body: EN_BODY, korean: EN_KO, sources: [EN], link_url: `${HOME}/schedule?ln=en&post=2`, area: '서울 성동구', created_at: ago(28) }),
    make('b3', 'naver', { status: '게시함', title: '[예시] 성수 겨울 팝업 세 곳, 기간과 예약', body: KO_BODY, area: '서울 성동구', posted_url: 'https://blog.naver.com/example/1', posted_at: ago(80), link_state: '정상', link_checked_at: ago(8), created_at: ago(100) }),
  ]
  const rules: BacklinkRule[] = [
    R(10, '링크', '우리 글 링크는 하나', '글 한 편에 우리 홈페이지 링크는 정해진 주소로 한 번만 넣고, 다른 링크는 넣지 않는다.', '자동 검사', '구글 스팸 정책', SPAM),
    R(20, '링크', '링크 글은 짧은 설명', "링크 글만 읽어도 무엇이 열리는지 알게 쓴다. '여기', '더 보기'처럼 쓰거나 검색어를 이어 붙이지 않는다.", '자동 검사', '구글 링크 권장 사항', LINK),
    R(50, '링크', '링크를 사지 않기', '돈이나 물건을 주고 링크를 받지 않는다. 무료로만 운영하고, 돈을 요구하는 매체는 멈춘다.', '사람 확인', '구글 스팸 정책', SPAM),
    R(80, '글', '문장을 새로 쓰기', '홈페이지 글이나 앞서 낸 기고를 옮기지 않는다. 구성과 문장과 보는 각도를 매체 독자에게 맞춰 새로 쓴다.', '글쓰기 지침', '구글 검색 블로그', 'https://developers.google.com/search/blog/2017/05/a-reminder-about-links-in-large-scale'),
    R(90, '글', '그 글만으로 끝나게', '링크를 누르지 않아도 독자가 답을 얻게 쓴다.', '글쓰기 지침', '아이보스 글쓰기 기준', 'https://www.i-boss.co.kr/ab-74540-1102'),
    R(150, '글', '마지막은 공간 소개', '어떤 주제든 마지막 소제목에서 자료에 나온 실제 공간 하나를 자리와 특징으로 소개하고 끝낸다.', '글쓰기 지침'),
    R(120, '자료', '자료에 있는 사실만', '날짜, 장소, 숫자, 이름은 주어진 자료에 있는 것만 쓴다. 자료에 없으면 쓰지 않는다.', '글쓰기 지침'),
    R(140, '자료', '다녀온 척하지 않기', '취재하지 않은 곳을 다녀온 것처럼 쓰지 않는다.', '글쓰기 지침'),
    R(180, '매체', '홍보 문구 금지', '문의, 상담, 견적, 업계 최고 같은 말을 쓰지 않는다.', '자동 검사', '오픈애즈 자주 묻는 질문', 'https://www.openads.co.kr/content/contentDetail?contsId=12143'),
    R(190, '매체', '누가 썼는지 밝히기', '글 끝에 더위클리 소속임과 링크가 우리 홈페이지임을 적는다. 시스템이 저절로 붙인다.', '자동 검사', '네이버 고객센터', 'https://help.naver.com/service/5626/contents/22928'),
    R(60, '운영', '매체에 올리는 일은 사람이', '구글은 자동 프로그램으로 링크를 만드는 일을 링크 스팸으로 정했다. 글과 검사까지 자동으로 하고, 승인과 올리기는 사람이 한다.', '사람 확인', '구글 스팸 정책', SPAM),
    R(210, '운영', '적게, 고르게', '하루 2편, 한 달 14편을 넘기지 않는다.', '자동 검사', '네이버 서치어드바이저', 'https://searchadvisor.naver.com/guide/content-abusing'),
  ]
  const find = (id: string) => { const r = rows.find(x => x.id === id); if (!r) throw new ApiError('없는 글입니다.'); return r }
  return {
    async backlinkState() { return structuredClone(state) },
    async listBacklinks() { return structuredClone(rows) },
    async listBacklinkOutlets() { return structuredClone(outlets) },
    async listBacklinkRules() { return structuredClone(rules) },
    async switchBacklinks(on) { state.on = on },
    async writeBacklink(key) {
      const o = outlets.find(x => x.key === key)!
      if (rows.some(r => r.outlet === key && ['확인 대기', '고칠 것', '승인', '쓰는 중'].includes(r.status))) throw new ApiError('이 매체에 아직 확인하거나 올리지 않은 글이 있습니다.')
      const id = crypto.randomUUID(), ko = o.lang === 'ko'
      rows.unshift(make(id, o.key, ko ? { title: '[예시] 연말 화면을 준비하는 다섯 단계', body: KO_BODY, created_at: now() } : { status: '실패', error: '체험 모드에서는 외국어 글을 쓰지 않습니다.', created_at: now() }))
      return id
    },
    async reviseBacklink(id, note) { const r = find(id); r.request = note; r.body = r.body.replace(' It is an unforgettable stop.', ''); r.korean = r.korean.replace(' 잊을 수 없는 곳이다.', ''); r.checks = measure(r); r.status = blocked(r.checks) ? '고칠 것' : '확인 대기' },
    async saveBacklink(id, d) { const r = find(id); Object.assign(r, d, { body: signed(d.body, r.lang) }); r.checks = measure(r); r.status = blocked(r.checks) ? '고칠 것' : '확인 대기' },
    async approveBacklink(id) { const r = find(id); if (blocked(r.checks)) throw new ApiError('고칠 곳이 있습니다.'); r.status = '승인'; r.approved_at = now() },
    async postBacklink(id, url) { const r = find(id), u = postedUrl(r.outlet, url); if (!u) throw new ApiError('이 매체의 글 주소를 붙여 넣어 주세요.'); Object.assign(r, { status: '게시함', posted_url: u.save, posted_at: now(), link_state: '정상', link_checked_at: now() }); return '정상' },
    async lookBacklink(id) { find(id).link_checked_at = now(); return '정상' },
    async dropBacklink(id) { find(id).status = '내림' },
    async setBacklinkOutlet(key, s) { outlets.find(o => o.key === key)!.state = s },
    async addBacklinkRule(title, body) { rules.push({ ...R(1000 + rules.length, '배운 것', title, body, '글쓰기 지침', '검수 의견') }) },
    async setBacklinkRule(id, active) { rules.find(r => r.id === id)!.active = active },
  }
}
