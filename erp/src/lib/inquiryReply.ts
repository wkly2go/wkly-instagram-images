// 홈페이지 문의에 쓰는 답장 글 (2026-12-31 · 시험 tests/inquiry-reply.test.ts) — 누를 때 불러옴 · AI 없음 · 보내기는 사람이
//  이미 적어 준 것은 다시 묻지 않음. 금액 · 되는지 안 되는지 · 일정 약속은 쓰지 않음(사람이 적음)
import type { InquiryBrief } from './followApi'
import { followupStage, waitDays } from './inquiryThreads.ts'
import { greet } from './mailRules.ts'
import type { Profile } from './types'

export type InquiryKind = '공간 대관' | '팝업 대행' | '전시·행사' | '매장·쇼룸' | '홍보·인터뷰' | '기타'
type Facts = Pick<InquiryBrief, 'category' | 'detail' | 'fields'>

const KINDS: [InquiryKind, RegExp][] = [
  ['공간 대관', /대관|임대|대여/], ['홍보·인터뷰', /홍보|광고|인터뷰|마케팅|캠페인|콘텐츠|취재/], ['팝업 대행', /팝업/],
  ['전시·행사', /전시|행사|부스|박람회|이벤트/], ['매장·쇼룸', /매장|쇼룸|인테리어|상업|카페|식당|음식점|사무|오피스|리뉴얼/],
]
/** 문의 종류: 고른 칸이 먼저, 없으면 적은 글 · 제목은 양식 이름이라 보지 않음 */
export function inquiryKind(q: Facts): InquiryKind {
  for (const t of [q.category, q.fields['문의 유형'], q.fields['공간 유형']]) {
    const hit = t && KINDS.find(([, re]) => re.test(t))
    if (hit) return hit[0]
  }
  // 글에서는 '신제품 홍보를 위한 팝업'처럼 홍보가 목적으로 나오니 맨 뒤에 봄
  return [...KINDS.filter(k => k[0] !== '홍보·인터뷰'), KINDS[1]].find(([, re]) => re.test(q.detail ?? ''))?.[0] ?? '기타'
}

const UNSET = /^[-–.\s]*$|^(아직\s*)?(미정|없음|없습니다|모름|미확정|추후|협의|상의|해당\s*없음|정해지지|정하지)/
/** 적어 준 것: '기간·오픈: 3월 초' 같은 줄은 이름과 값으로 (미정은 뺌), 나머지는 글로 */
function told(q: Facts): { rows: [string, string][]; free: string } {
  const rows: [string, string][] = Object.entries(q.fields)
  const free: string[] = []
  for (const l of (q.detail ?? '').split('\n')) {
    const m = /^\s*([^:：]{1,14}?)\s*[:：]\s*(.*)$/.exec(l)
    // 이름과 연락처는 묻는 것과 상관없음 (브랜드 이름에 든 '성수'를 장소로 읽지 않게)
    if (m && /^(이름|담당자|브랜드|회사|상호|연락처|전화|휴대폰|이메일|메일)/.test(m[1])) continue
    if (m && !/^(메모|문의\s*내용|내용|목적)$/.test(m[1])) rows.push([m[1], m[2].trim()])
    else free.push(m ? m[2] : l)
  }
  // 전화번호와 구독자 수 · 매출은 일정이나 예산이 아님
  const text = free.join('\n').replace(/0\d{1,2}[-.\s]?\d{3,4}[-.\s]?\d{4}/g, ' ').replace(/(구독자|팔로워|매출)[^\n\d]{0,6}\d[\d,.]*\s*(천만|백만|만|억)?\s*(명|원)?/g, '$1')
  return { rows: rows.filter(([, v]) => !UNSET.test(v) || /\d/.test(v)), free: text }
}
const WHEN = /기간|오픈|일정|시기|날짜/, WHERE = /상권|면적|장소|지역|위치|주소|평수/, COST = /예산|비용/
const WHEN_TEXT = /\d{1,2}\s*월|20\d{2}\s*[./-]\s*\d|\d{1,2}\/\d{1,2}|분기|반기|(이번|다음)\s*(달|주)|내년|연말|연초|(봄|여름|가을|겨울)(에|쯤|철|\s)/
const WHERE_TEXT = /\d\s*(평|㎡|m2|제곱)|성수|홍대|한남|이태원|잠실|여의도|강남|압구정|신사동|청담|명동|종로|연남|합정|용산|북촌|서촌|을지로|부산|대구|대전|광주|제주|판교|백화점|더현대|코엑스|스타필드|[가-힣]{2,}(역|구청)\s*(근처|앞|쪽)/
const COST_TEXT = /예산[^\n]{0,14}\d|예산[^\n]{0,8}[일이삼사오육칠팔구십백천]+\s*(만|억)|\d[\d,.]*\s*(천만|백만|만|억)(?!\s*(명|개|회|부|뷰|팔로워))|\d{1,3}(,\d{3}){2}|\d\s*원/
export type Asked = '일정' | '장소' | '예산'
/** 아직 적어 주지 않은 것만 */
export function inquiryMissing(q: Facts): Asked[] {
  const { rows, free } = told(q)
  const has = (name: RegExp, text: RegExp) => rows.some(([k, v]) => name.test(k) || text.test(v)) || text.test(free)
  const out: Asked[] = []
  if (!has(WHEN, WHEN_TEXT)) out.push('일정')
  // 홍보와 인터뷰는 장소가 없어도 되는 일
  if (inquiryKind(q) !== '홍보·인터뷰' && !has(WHERE, WHERE_TEXT)) out.push('장소')
  if (!has(COST, COST_TEXT)) out.push('예산')
  return out
}

const ASK: Record<Asked, string> = { 일정: '희망 일정 (시작 시기와 기간)', 장소: '장소와 면적 (정해진 곳이 있으면 주소)', 예산: '예산 범위 (대략이어도 괜찮습니다)' }
/** 종류마다 하나씩 더 묻는 것 · 이미 적었으면 묻지 않음 */
const MORE: Record<InquiryKind, [string, RegExp]> = {
  '공간 대관': ['공간에 들일 집기와 필요한 설비 (전기 · 급배수 · 주차 등)', /집기|설비|전기|급배수|주차|반입/],
  '팝업 대행': ['맡기실 범위 (기획 · 설계 · 시공 · 운영)', /진행 범위|필요한 서비스|기획|설계|시공|운영/],
  '전시·행사': ['예상 방문객 수와 맡기실 범위', /진행 범위|필요한 서비스|방문객|관람객|참가자|\d\s*명/],
  '매장·쇼룸': ['지금 공간의 상태와 도면이 있는지', /도면|철거|공실|빈 공간|영업 중/],
  '홍보·인터뷰': ['알리고 싶은 내용과 원하시는 형식 (기사 · 영상 · 인터뷰)', /기사|영상|릴스|인터뷰|게시/],
  기타: ['참고하고 계신 자료나 사례', /참고|사례|레퍼런스/],
}
/** 고객이 물은 것이 있으면 사람이 답을 적어야 보낼 수 있음 (빈 줄표가 있으면 메일 쓰기 창이 막음) */
const ASKED = /[?？]|얼마|알고\s*싶|궁금|가능\s*(한가|한지|할까|할지|여부)|되나요|될까요|있나요|있을까요/
const ASKED_COST = /얼마|(비용|금액|가격|단가|대관료|견적)[^\n]{0,14}([?？]|알고\s*싶|궁금|문의|알려)/
/** 적어 준 일정과 장소를 되짚음 (긴 것 · 금액이 든 것은 뺌) */
function echo(q: Facts): string {
  const { rows } = told(q)
  const pick = (re: RegExp) => rows.find(([k, v]) => re.test(k) && v.length <= 30 && !COST_TEXT.test(v))?.[1]
  const [when, where] = [pick(WHEN), pick(WHERE)]
  return when || where ? ` 적어 주신 ${[when && `일정(${when})`, where && `장소(${where})`].filter(Boolean).join('과 ')}${where ? '를' : '을'} 확인했습니다.` : ''
}

/** 마지막으로 보낸 뒤 3 · 7 · 14일이 지난 때 (아직이면 null) */
export const inquiryStage = (q: Pick<InquiryBrief, 'state' | 'last_out_at'>, now = Date.now()) =>
  (q.state === '회신 대기' ? followupStage(waitDays({ state: q.state, last_in_at: null, last_out_at: q.last_out_at }, now)) : null)

/** 문의 → 메일 제목과 본문 (서명은 메일 쓰기 창이 붙임) */
export function inquiryMail(q: Pick<InquiryBrief, 'site' | 'brand' | 'person' | 'state' | 'last_out_at'> & Facts, me: Pick<Profile, 'name'>, now = Date.now()): { subject: string; body: string } {
  const kind = inquiryKind(q)
  const what = kind === '기타' ? '문의' : `${kind} 문의`
  // 비용을 물은 분에게 예산을 되묻지 않음
  const missing = inquiryMissing(q).filter(k => k !== '예산' || !ASKED_COST.test(told(q).free))
  const stage = inquiryStage(q, now)
  const lines =
    // 고객이 물은 것에는 사람이 답을 적음 (빈 줄표가 있으면 보내지지 않음)
    q.state === '우리 답 필요' ? ['보내 주신 메일 잘 받았습니다. 말씀하신 내용에 답변드립니다.', '', '- ']
    : stage === 3 ? [`지난번 ${what}에 드린 메일을 확인하셨는지 여쭙니다.`, '', missing.length ? `${missing.join(' · ')} 가운데 정해진 것 하나만 알려 주셔도 됩니다.` : '궁금하신 점이나 더 필요한 자료가 있으면 알려 주세요.']
    : stage === 7 ? [`${what} 검토에 도움이 필요하신지 여쭙고자 연락드립니다.`, '', '비슷한 사례가 필요하시면 이 메일로 알려 주세요.', '내부 검토 중이시면 결정 시기만 알려 주셔도 됩니다.']
    : stage === 14 ? [`${what} 건으로 마지막으로 연락드립니다.`, '', '지금은 진행이 어려우신 것으로 알고 정리해 두겠습니다.', '다시 필요하실 때 이 메일에 답해 주시면 이어서 도와드리겠습니다.']
    : q.state === '회신 대기' ? []
    : [`문의해 주셔서 감사합니다. 보내 주신 ${what}를 잘 받았습니다.${echo(q)}`, '', ...(ASKED.test(told(q).free) ? ['문의하신 내용에 답변드립니다.', '', '- ', ''] : []), ...first()]
  function first(): string[] {
    if (!missing.length) return ['자세한 내용은 통화로 여쭙고자 합니다.', '통화하기 편하신 날짜와 시간을 알려 주세요.']
    const { rows, free } = told(q)
    const [more, known] = MORE[kind]
    const asks = [...missing.map(k => ASK[k]), ...(known.test(`${rows.flat().join(' ')}\n${free}`) ? [] : [more])]
    return ['정확히 안내해 드리기 위해 아래 내용을 여쭙니다.', '', ...asks.map((a, i) => `${i + 1}. ${a}`), '', '아직 정해지지 않은 것은 비워 두셔도 됩니다.', '통화가 편하시면 가능하신 시간을 알려 주세요.']
  }
  return {
    subject: q.state === '회신 대기' ? `${what} 건으로 다시 연락드립니다` : `${what}에 답변드립니다`,
    body: greet({ company: q.site, me, prefix: '', who: q.person || (q.brand && `${q.brand} 담당자`) }) + (lines.length ? [...lines, '', '감사합니다.'].join('\n') : ''),
  }
}
