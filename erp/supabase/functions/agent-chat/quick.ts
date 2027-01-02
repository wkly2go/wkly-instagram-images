// AI 없이 바로 답하는 말 알아보기 (2026-12-30 대표 '인트라넷의 ai 사용을 최소한으로 만들어 인트라넷 자체로 운영 되도록 성능을 올려')
//  - 네트워크 없는 규칙만. 찾아서 답을 적는 일은 quickRun.ts · 화면도 이 파일의 말을 같이 씀 · 시험 tests/assistant-quick.test.ts
//  - 글 전체가 모양에 맞을 때만 알아듣는다. 말이 하나라도 남으면 null 을 돌려주고 AI 가 답한다 (놓치면 돈이 들지만, 틀리면 믿음을 잃음)

import { withoutNote } from './ruleNote.ts'

export * from './ruleNote.ts'

/** 비서 창의 빠른 물음: 모두 AI 없이 답한다 */
export const QUICK_ASKS = ['오늘 일정', '내 할 일', '지연된 일', '오늘 온 메일']

export type Day = 'today' | 'tomorrow' | 'after' | 'yesterday' | 'week' | 'next_week' | 'seven'
export type Intent = 'schedule' | 'tasks' | 'late' | 'approvals' | 'mail' | 'project' | 'contact' | 'find' | 'attendance' | 'receivable' | 'payable' | 'ads' | 'ai_cost' | 'howto' | 'deeds' | 'thanks' | 'dev'
export interface Match { intent: Intent; args: { day?: Day; name?: string; kind?: 'files' | 'mail' | 'all'; scope?: 'me' | 'team'; company?: '더위클리' | '아트리어' }; sure: number }

const DAYS: Record<string, Day> = { 오늘: 'today', 내일: 'tomorrow', 모레: 'after', 어제: 'yesterday', 이번주: 'week', 다음주: 'next_week' }
export const DAY_NAME: Record<Day, string> = { today: '오늘', tomorrow: '내일', after: '모레', yesterday: '어제', week: '이번 주', next_week: '다음 주', seven: '앞으로 7일' }
const DAY = '(오늘|내일|모레|이번 주|다음 주)'
/** 물음의 꼬리말: 조사 + 뭐야 · 있어 + 알려 · 보여 + 줘. 시키는 말(잡아 · 만들어 · 보내)은 넣지 않는다 */
const END = '(?:은|는|이|가|을|를|도)? (?:좀|다|전부|모두)? (?:뭐|뭐가|무엇|어때|어떻게 돼)? (?:야|지|니|있어|있지|있니|있나|있나요|있어요|있는지|이야|예요|인가요)? (?:좀)? (?:알려|보여|말해|확인|확인해|정리해|요약해|브리핑해|체크해)? (?:줘|줘요|주세요|줄래|봐|봐줘|부탁해|부탁해요)? (?:요)?$'
/** 빈칸 하나 = 띄어쓰기가 있어도 없어도 됨 */
const rx = (s: string): RegExp => new RegExp(s.replace(/ /g, '\\s*'), 'i')
const CO = '(?:(더위클리|아트리어) )?'

const SCHEDULE = rx(`^(?:${DAY} (?:의|은|은 내)? )?(?:내 )?(?:일정|스케줄|스케쥴|약속|미팅)(?:표)? ${END}`)
const TASKS = rx(`^(?:${DAY} (?:의|은|은 내)? )?(?:내(?:가)? )?(?:할 일|해야 할 일|해야 할 거|할 거) (?:목록)? ${END}`)
const TODO = rx(`^${DAY} (?:은)? (?:내가|나)? (?:뭐|뭘|무엇을) 해야 (?:해|돼|하지|되지|하나|할까)(?:요)?$`)
const BRIEF = rx(`^(?:오늘 |아침 |하루 )?브리핑 (?:좀)? (?:해)? (?:줘|주세요|부탁해)?$`)
const LATE = rx(`^(?:(내|나의|팀|우리 팀|전체|회사 전체|팀원) )?(?:지연|밀린|기한 지난|마감 지난|늦어진) (?:된|중인)? (?:할 일|업무|일|거|것)? (?:목록)? ${END}`)
const APPROVALS = rx(`^(?:내가 )?(?:(?:결재|승인) (?:대기|할|해야 할|기다리는|대기 중인) (?:거|것|건|문서|일)?|(?:대기 중인|기다리는|남은|밀린) (?:결재|승인)(?: 건)?) (?:목록)? ${END}`)
const APPROVALS2 = rx(`^(?:결재) (?:뭐)? (?:있어|있나|있나요|남은 거 있어|확인해 줘|확인)$`)
const MAIL = rx(`^(오늘|어제)? (?:새로 |새 )?(?:온|들어온|받은)? (?:회사 )?(?:메일|이메일) (?:온 거|온 것|목록)? ${END}`)
const MAIL2 = rx(`^(오늘|어제)? (?:새로 |새 )?(?:회사 )?(?:메일|이메일) (?:뭐)? (?:왔어|왔나|왔나요|왔니|온 거 있어|온 거 있나)(?:요)?$`)
const PROJECT = rx(`^(.{2,30}?) (프로젝트) (?:진행)? (?:상태|현황|상황|어디까지 (?:됐어|됐나|왔어)) ${END}`)
const PROJECT2 = rx(`^(.{2,30}?) (?:진행) (?:상태|현황|상황) ${END}`)
const CONTACT = rx(`^(.{2,30}?) (?:전화 번호|연락처|이메일 주소|메일 주소) ${END}`)
const FIND = rx(`^(?:드라이브에서 |인트라넷에서 )?(.{2,40}?) (파일|문서|자료|계약서|견적서|도면|제안서|메일|이메일) (?:을|를|은|는|이|가)? (?:좀)? (?:찾아 줘|찾아 봐|찾아 주세요|검색해 줘|검색해 주세요|어디 있어|어디 있지|어디 있나|어딨어|어딨지)(?:요)?$`)
const FIND2 = rx(`^인트라넷에서 (.{2,40}?) (?:을|를)? (?:찾아 줘|찾아 봐|찾아 주세요|검색해 줘)$`)
const ATTEND = rx(`^(?:오늘 )?(?:팀원 |직원 )?(?:출근 (?:현황|상황|상태|한 사람|안 한 사람|누가 했어|누구 했어)|미출근자?) ${END}`)
const ATTEND2 = rx(`^(?:오늘 )?(?:누가|누구) 출근 (?:했어|했나|했지|했니|안 했어)(?:요)?$`)
const RECV = rx(`^${CO}(?:미수금|받을 돈|못 받은 돈|안 들어온 돈) (?:현황|목록)? (?:얼마)? ${END}`)
const PAY = rx(`^${CO}(?:미지급금|줄 돈|나갈 돈|지급할 돈) (?:현황|목록)? (?:얼마)? ${END}`)
const ADS = rx(`^${CO}(?:어제 광고|광고 어제) (?:숫자|성과|결과|수치|비용|현황)? ${END}`)
const AICOST = rx(`^(?:이번 달 )?(?:AI|에이아이|클로드|콘솔) (?:비용|사용량|사용료|요금) (?:얼마|얼마나 썼어)? ${END}`)
const HOWTO = rx(`^(.{2,40}?) (?:하는 (?:법|방법)|(?:는|은) (?:법|방법)|사용법) ${END}`)
/** 비서가 무엇을 대신 하는지 묻는 말 (답 deeds.ts). 메뉴 이름이 아니면 quickRun 이 null 을 돌려주고 AI 가 답한다 */
const CAN = '(?:비서가|비서는|네가|니가|너는|넌)? (?:뭐|뭘|무엇을|무슨 일을|어떤 일을) (?:대신)? (?:할 수 있어|할 수 있나|할 수 있니|해 줄 수 있어|해 줄 수 있나|해 줄 수 있니|할 줄 알아|맡길 수 있어|시킬 수 있어)(?:요)?$'
const DEEDS_ALL = rx(`^${CAN}`)
const DEEDS_ONE = rx(`^(.{1,12}?) (?:메뉴|화면)? 에서 (?:는)? ${CAN}`)
const DEEDS_TELL = rx(`^(.{1,12}?) (?:메뉴|화면) (?:을|를|은|는)? (?:좀)? 설명 (?:좀)? 해 (?:줘|주세요|줄래)$`)
/** 규칙이 맡지 않는 말: 까닭 · 생각 · 글쓰기 · 고쳐 말하기 · 두 가지 부탁 */
const THINK = /왜|어떻게\s*(?!돼)|추천|분석|비교|번역|작성|초안|써\s*(줘|주|봐)|설명|아니[,\s]|다시|말고|그리고|그거|아까|이거|위에|하고\s|한\s*다음|제외|빼고|개인\s*메일|네이버/
/** 이름 자리에 이런 말이 있으면 뜻을 읽어야 하는 물음이라 규칙이 맡지 않는다 */
const VAGUE = /(에서|에게|까지|부터|보다|중에|중에서|관련해서|있는|없는|보낸|받은|올린|만든|지난|어제|오늘|내일|최근|이번|다음|내가|제일|가장|모든|전체|전부|계좌|주민|사업자|비밀|맛집|뉴스|사례|레퍼런스|인터넷|구글|유튜브|인스타|경쟁사|PC|피씨|컴퓨터|바탕화면)/i
/** 무엇을 가리키는지 앞의 말이나 화면을 봐야 하는 이름, 누구인지 정해지지 않은 이름 */
const POINTS = /^(?:이|그|저|내|제|나의|우리|저희|여기|거기|현재|지금|방금|아까|해당|첨부|현장|담당자?|업체|거래처|고객사?|(?:외주|협력) ?(?:업체|사)|(?:대표|사장|팀장|담당자)님?)(?:\s|$)/
const POLITE = /^(?:비서야|비서님|내\s*비서|저기|혹시|음|아)[,\s]+/

/** 물음 다듬기: 부르는 말 · 끝 부호를 뗀다 */
export const tidy = (t: string): string => t.normalize('NFC').replace(/\s+/g, ' ').trim().replace(POLITE, '').replace(/[\s?!.~^ㅋㅎㅠㅜ]+$/u, '').trim()

const ACK = /^(?:네|넵|넹|응|ㅇㅇ|ㅇㅋ|오케이|ok|okay|알겠어|알겠어요|알겠습니다|확인|확인했어|확인했습니다|좋아|좋아요|그래|됐어|됐어요)$/i
const THANKS = /^(?:(?:네|응|아|오)[,\s]*)?(?:고마워|고마워요|고맙습니다|감사|감사해|감사해요|감사합니다|수고했어|수고했어요|수고하셨습니다|잘했어|굿|땡큐)$/
const EMOJI = /^[\p{Extended_Pictographic}\u{1F3FB}-\u{1F3FF}\uFE0F\u200D\s]+$/u
/** 앞의 비서 글이 물음이나 권유로 끝났으면 '네'는 대답이라 AI 가 이어 받는다 */
const ASKED = /\?|까요|주세요|주십|주시|주셔|원하시|할게요|겠|드릴|드립니다|부탁|말씀|알려|골라|여부|할지/
export const THANKS_REPLY = '네, 필요하시면 언제든 말씀해 주세요.'

/** 고맙다 · 확인했다는 말인지. last = 바로 앞의 비서 글 */
export function isThanks(text: string, last: string): boolean {
  const t = text.normalize('NFC').trim()
  if (!t || t.length > 20) return false
  // '등록할까요?' 뒤의 '네 고마워요' · 굿 · 👍 는 하라는 말이다
  if (/까요/.test(last) && (EMOJI.test(t) || /^(네|응|굿)/.test(t))) return false
  if (EMOJI.test(t)) return true
  const s = tidy(t)
  return THANKS.test(s) || (ACK.test(s) && (last === THANKS_REPLY || !ASKED.test(last)))
}

const SCREEN = /^(?:이|왼쪽|오른쪽|위쪽|아래쪽|아래|상단|하단|메인|첫)?\s*(?:인트라넷|채팅창|비서\s*창|대시보드|메뉴|버튼|단추|아이콘|화면|탭|글자\s*크기|글씨\s*크기|폰트)/
const CHANGE = /(?:고쳐|수정해|바꿔|변경해|키워|줄여|옮겨|없애|삭제해|추가해|개발해|만들어)\s*(?:줘|주세요|줄래|봐)?$/
const DATA = /할\s*일|일정|프로젝트|메일|파일|자료|보드|업무|일지|견적|계약|결제|결재|구독|거래처|연락처|휴가|예약|글|문안|보고|메모|상태|캡처|사진|내용|에서|으로|이라고/
/** 인트라넷 화면 · 기능을 고쳐 달라는 말 (비서가 맡지 않는 일 · 2026-11-29 대표 규칙). 자료를 다루는 말이 섞이면 아님 */
export const isDevWork = (t: string): boolean => t.length <= 40 && SCREEN.test(t) && CHANGE.test(t) && !DATA.test(t.replace(/글자|글씨|대시보드/g, ''))

export function match(text: string, hasFiles = false): Match | null {
  if (hasFiles || /\n/.test(text.trim())) return null
  const t = tidy(text)
  if (t.length < 2 || t.length > 60) return null
  if (isDevWork(t)) return { intent: 'dev', args: {}, sure: 0.9 }
  if (DEEDS_ALL.test(t)) return { intent: 'deeds', args: {}, sure: 1 }
  const menu = t.match(DEEDS_ONE) ?? t.match(DEEDS_TELL)
  if (menu && !/^(?:이|그|저|여기|거기|지금|현재|해당)$|[이그저]거$|것$/.test(menu[1].trim())) return { intent: 'deeds', args: { name: menu[1].trim() }, sure: 1 }
  if (THINK.test(t)) return null
  const day = (v: string | undefined, none: Day): Day => (v ? DAYS[v.replace(/\s/g, '')] ?? none : none)
  const co = (v?: string) => (v ? { company: v as '더위클리' | '아트리어' } : {})
  let m: RegExpMatchArray | null
  if ((m = t.match(SCHEDULE))) return { intent: 'schedule', args: { day: day(m[1], 'seven') }, sure: 1 }
  if ((m = t.match(TODO))) return { intent: 'tasks', args: { day: day(m[1], 'today') }, sure: 1 }
  if (BRIEF.test(t)) return { intent: 'tasks', args: { day: 'today' }, sure: 1 }
  if ((m = t.match(TASKS))) return { intent: 'tasks', args: m[1] ? { day: day(m[1], 'today') } : {}, sure: 1 }
  if ((m = t.match(LATE))) return { intent: 'late', args: { scope: m[1] && !/^(내|나의)$/.test(m[1]) ? 'team' : 'me' }, sure: 1 }
  if (APPROVALS.test(t) || APPROVALS2.test(t)) return { intent: 'approvals', args: {}, sure: 1 }
  if ((m = t.match(MAIL) ?? t.match(MAIL2))) return { intent: 'mail', args: { day: m[1] === '어제' ? 'yesterday' : 'today' }, sure: 1 }
  if (ATTEND.test(t) || ATTEND2.test(t)) return { intent: 'attendance', args: {}, sure: 1 }
  if ((m = t.match(RECV))) return { intent: 'receivable', args: co(m[1]), sure: 1 }
  if ((m = t.match(PAY))) return { intent: 'payable', args: co(m[1]), sure: 1 }
  if ((m = t.match(ADS))) return { intent: 'ads', args: co(m[1]), sure: 1 }
  if (AICOST.test(t)) return { intent: 'ai_cost', args: {}, sure: 1 }
  const name = (v: string) => v.trim().replace(/\s*(의|에 대한|관련)$/, '').trim()
  const named = (v: string) => { const n = name(v); return n.length >= 2 && !VAGUE.test(n) && !POINTS.test(n) ? n : null }
  let n: string | null
  if ((m = t.match(PROJECT)) && (n = named(m[1]))) return { intent: 'project', args: { name: n }, sure: 1 }
  if ((m = t.match(PROJECT2)) && (n = named(m[1]))) return { intent: 'project', args: { name: n }, sure: 0.7 }
  if ((m = t.match(CONTACT)) && (n = named(m[1]))) return { intent: 'contact', args: { name: n }, sure: 1 }
  if ((m = t.match(FIND)) && (n = named(m[1]))) {
    const mail = /메일/.test(m[2])
    return { intent: 'find', args: { name: mail || /^(파일|문서|자료)$/.test(m[2]) ? n : `${n} ${m[2]}`, kind: mail ? 'mail' : 'files' }, sure: 1 }
  }
  if ((m = t.match(FIND2)) && (n = named(m[1]))) return { intent: 'find', args: { name: n, kind: 'all' }, sure: 1 }
  if ((m = t.match(HOWTO)) && (n = named(m[1]))) return { intent: 'howto', args: { name: n }, sure: 0.8 }
  return null
}

// ---------------------------------------------------------------------
// 글 없이 올린 파일 · PC 결과
// ---------------------------------------------------------------------
/** 글 없이 파일만 올린 글인지 (화면이 '📎 이름'으로 넣음) */
export const isBareFile = (content: string, attachment: { path?: string; name?: string } | null | undefined): boolean => !!attachment?.path && /^📎 /u.test(content) && !content.includes('\n')
export const FILE_ASK = '받았습니다. 무엇을 할까요?'
export const fileAsk = (names: string[]): string => `${names.length > 1 ? `파일 ${names.length}개` : `'${(names[0] ?? '파일').slice(0, 60)}'`} ${FILE_ASK}\n· 읽고 요약해 줘\n· (프로젝트 이름) 폴더에 저장해 줘\n· 할 일로 만들어 줘`

export const PC_MARK = '[PC 결과]'
export const PC_DONE = 'PC 에서 한 결과입니다. 이어서 할 일이 있으면 말씀해 주세요.'
export const PC_FAILED = 'PC 에서 하지 못했습니다. 까닭은 위에 적혀 있습니다.'
/** 비서가 파일이나 사진을 올려 달라고 했는지 */
export const wantsFile = (t: string): boolean => !t.includes(FILE_ASK) && /(사진|파일|첨부|캡처|이미지|문서|PDF)[^\n]{0,24}(보이지 않|안 보|올려|보내|넣어|첨부해|주시)/i.test(t.slice(-300))
const PC_READ = /^\[PC 결과\] (화면 캡처|폴더 목록|파일 읽기|파일 찾기|크롬 탭 목록|열린 창 목록)(?! — 하지 못함)/
export interface Line { user_id: string; content: string; created_at: string; parent_id?: number | null; attachment?: { path?: string; name?: string } | null }
const PC_ACT = /^\[PC 결과\] (열기|명령 실행)(?! — 하지 못함)/
/** PC 결과를 AI 가 이어 받을지: 읽어 온 것(열기 · 실행은 '열고 …'처럼 뒤의 일이 있을 때만)이고, 사람이 부탁한 지 10분 안이며, 그 부탁에서 세 번째까지만. rows 는 오래된 것부터 · 마지막이 이 결과 */
export function pcGoesOn(rows: Line[], ownerId: string): boolean {
  const last = rows[rows.length - 1]
  if (!last || !(PC_READ.test(last.content) || PC_ACT.test(last.content))) return false
  let n = 0
  for (let i = rows.length - 1; i >= 0; i--) {
    const r = rows[i]
    if (r.user_id !== ownerId) continue
    if (r.content.startsWith(PC_MARK)) { n++; continue }
    if (PC_ACT.test(last.content) && !/[가-힣](고|서)\s|다음|그리고|뒤에|후에/.test(r.content.split(/\n\s*질문:\s*/).pop() ?? '')) return false
    return n <= 3 && Date.parse(last.created_at) - Date.parse(r.created_at) <= 10 * 60_000
  }
  return false
}

// ---------------------------------------------------------------------
// AI 에게 보낼 것 줄이기
// ---------------------------------------------------------------------
/** 앞의 말을 가리키는 물음인지 (그러면 대화를 길게 보냄) */
export const looksBack = (t: string): boolean => /아까|위에|위의|앞에서|방금|그거|그것|그건|그 (사람|프로젝트|일|파일|메일|글|내용)|이전|지난번|전에|계속|이어서|마저/.test(t)
const aboutFiles = (t: string): boolean => /사진|이미지|캡처|파일|첨부|문서|엑셀|PDF|올린|보낸 거|이거|이것|여기|읽|영수증|계산서|계약서|견적서/i.test(t)
const HISTORY = 12
const HISTORY_LONG = 30
/** AI 에게 보낼 최근 대화 (오래된 것부터 받음). 앞 글에 붙은 화면 정보 · 긴 PC 결과 · 규칙 표시는 뺀다 */
export function trimHistory<T extends Line>(rows: T[], text: string, hasFiles: boolean): T[] {
  const keep = rows.slice(-(looksBack(text) || hasFiles ? HISTORY_LONG : HISTORY))
  return keep.map((r, i) => {
    if (i === keep.length - 1) return r
    let c = withoutNote(r.content).replace(/^\[(?:화면|업무 상담)\][\s\S]*\n\s*질문:\s*/, '')
    if (c.startsWith(PC_MARK) && c.length > 400) c = `${c.slice(0, 400)}\n…(줄임)`
    return { ...r, content: c }
  })
}
/** AI 에게 보일 사진 · 파일이 든 글: 바로 앞의 물음에 붙은 것부터('총액은?'처럼 이어 묻는 말). 파일을 가리키는 말이거나 답글이면 최근 것 모두(30분 안은 images.ts 가 거름) */
export function filesFor<T extends Line>(rows: T[], agentId: string, text: string): T[] {
  const last = rows[rows.length - 1]
  if (!last || aboutFiles(text) || looksBack(text) || last.parent_id) return rows
  const said = rows.flatMap((r, i) => (r.user_id === agentId && !r.content.includes(FILE_ASK) ? [i + 1] : []))
  return rows.slice(said[said.length - 2] ?? 0)
}

/** 말에 따라 꺼내는 도구 묶음. 여기에 없는 도구는 늘 보낸다 */
const TOOL_GROUPS: { words: RegExp; tools: string[] }[] = [
  { words: /드라이브|폴더|정리|옮|저장|이름\s*바꾸|휴지통|계약서|견적서|첨부|파일|올려|사진/, tools: ['save_to_project_folder', 'organize_drive', 'save_project_doc'] },
  { words: /돈|금액|결제|입금|지급|수금|송금|미수|계좌|세금|세무|계산서|영수증|구독|요금|비용|임대료|월세|관리비|통장|장부|경리|부가세|지출|정산|급여|보험|만\s*원|[0-9]\s*원|\d{1,3},\d{3}/, tools: ['accounting', 'list_payments', 'save_payment', 'list_subscriptions', 'save_subscription'] },
  { words: /메일|답장|회신|문안|네이버|개인\s*계정|초안|지메일/, tools: ['read_mail', 'personal_mail', 'save_mail_draft', 'queue_mail_work'] },
  { words: /보드|칠판/, tools: ['board_list', 'board_read', 'board_edit'] },
  { words: /휴가|연차|반차|병가|경조사|외근|재택|직출|근태|신청|쉬/, tools: ['request_leave', 'request_work_plan', 'my_requests', 'list_leave', 'decide_leave'] },
  { words: /결재|승인|반려|인사|직함|직급|입사|생일|사번|주소/, tools: ['list_approvals', 'decide_approval', 'request_approval', 'update_person'] },
  { words: /지워|삭제|없애|취소/, tools: ['delete_record'] },
  { words: /일지|기록|주간|보고|한\s*일/, tools: ['update_work_log', 'my_work_logs'] },
  { words: /예약|마다|매일|매주|매월|평일|나중에|알람|\d\s*시|리마인드|내일|모레/, tools: ['schedule_work', 'list_schedules', 'cancel_schedule'] },
  { words: /지원\s*사업|공고|투자|사업\s*계획|정부|팁스|IR|R&D/i, tools: ['gov_read', 'gov_ask_expert'] },
  { words: /PC|피씨|컴퓨터|캡처|크롬|창|열어|켜|꺼|프로그램|다운로드|바탕\s*화면|에이전트|허용|허락|권한|거둬|개발|팀장|맡겨|실행/i, tools: ['my_permissions', 'request_permission', 'grant_permission', 'pc_command', 'list_api_agents', 'instruct_api_agent', 'handoff', 'dev_request_status'] },
]
export const GROUPED_TOOLS = new Set(TOOL_GROUPS.flatMap(g => g.tools))
/** 이번에 빼 둘 도구 이름. around = 바로 앞의 말('응 그렇게 해 줘'가 가리키는 것). 긴 부탁이면 아무것도 빼지 않는다 */
export function toolsAside(text: string, around = ''): Set<string> {
  if (text.length > 400) return new Set()
  const all = `${text}\n${around}`
  return new Set(TOOL_GROUPS.filter(g => !g.words.test(all)).flatMap(g => g.tools))
}

// ---------------------------------------------------------------------
// 쓰는 일은 아직 규칙이 하지 않는다: 규칙이라면 무엇을 했을지만 적어 두고 AI 가 한 것과 견준다
// ---------------------------------------------------------------------
export interface Guess { intent: 'task_add' | 'task_done' | 'log_add'; title: string; due: string | null }
const ADD = rx('^(?:내 )?(?:할 일)(?:에|로)? ?[:：]? ?(.{2,60}?) (?:추가|등록|넣어|추가해|등록해|만들어) (?:줘|주세요)?$')
const ADD2 = rx('^(.{2,60}?) (?:을|를)? (?:내 )?할 일(?:로|에|을)? (?:추가|추가해|등록해|넣어|만들어) (?:줘|주세요)?$')
const DONE = rx('^(.{2,50}?) (?:은|는|을|를)? (?:완료|완료 처리|완료로 바꿔|끝난 걸로) (?:해|했어)? (?:줘|주세요)?$')
const LOG = rx('^(.{2,60}?)[,.]? (?:이라고|라고)? (?:업무 )?일지(?:에|로) (?:적어|기록해|써|남겨|넣어) (?:줘|주세요)?$')
const add = (today: string, n: number) => new Date(Date.parse(`${today}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10)
/** 글 앞의 날짜(오늘 · 내일 · 모레 · 1월 5일까지) */
function dated(v: string, today: string): { title: string; due: string | null } {
  const w = v.match(/^(오늘|내일|모레)\s*(?:까지)?\s*(.+)$/)
  if (w) return { title: w[2].trim(), due: add(today, w[1] === '오늘' ? 0 : w[1] === '내일' ? 1 : 2) }
  const d = v.match(/^(\d{1,2})월\s*(\d{1,2})일\s*(?:까지)?\s*(.+)$/)
  if (d) {
    const md = `${d[1].padStart(2, '0')}-${d[2].padStart(2, '0')}`
    const y = Number(today.slice(0, 4)) + (md < today.slice(5) ? 1 : 0)
    return { title: d[3].trim(), due: `${y}-${md}` }
  }
  return { title: v.trim(), due: null }
}
export function guessWrite(text: string, today: string, hasFiles = false): Guess | null {
  if (hasFiles || /\n/.test(text.trim())) return null
  const t = tidy(text)
  if (t.length > 80 || THINK.test(t)) return null
  let m: RegExpMatchArray | null
  if ((m = t.match(LOG))) return { intent: 'log_add', title: m[1].trim(), due: null }
  if ((m = t.match(ADD) ?? t.match(ADD2))) return { intent: 'task_add', ...dated(m[1], today) }
  if ((m = t.match(DONE))) return { intent: 'task_done', title: m[1].trim(), due: null }
  return null
}
export interface Call { name: string; input: Record<string, unknown>; ok: boolean; title?: string }
/** AI 가 실제로 한 일이 규칙의 짐작과 같은지: 같은 도구를 한 번만 썼고 제목 · 날짜가 맞음 */
export function sameAsAi(g: Guess, calls: Call[]): boolean {
  const flat = (v: unknown) => String(v ?? '').toLowerCase().replace(/[^0-9a-z가-힣]/g, '')
  const writes = calls.filter(c => c.ok && ['create_task', 'update_task', 'add_work_log'].includes(c.name))
  if (writes.length !== 1) return false
  const c = writes[0]
  if (c.name !== { task_add: 'create_task', task_done: 'update_task', log_add: 'add_work_log' }[g.intent]) return false
  if (g.intent === 'task_done' && c.input.status !== '완료') return false
  if (g.intent === 'task_add' && (c.input.due_date ?? null) !== g.due) return false
  const a = flat(g.title), b = flat(c.title ?? c.input.title ?? c.input.content)
  return !!a && !!b && (a.includes(b) || b.includes(a))
}
