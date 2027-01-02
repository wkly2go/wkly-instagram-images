/** 다른 회사 AI 에 보내면 안 되는 내용인지. 걸린 까닭을 돌려준다 (없으면 null) */
export function privateIn(text: string): string | null {
  const t = text.normalize('NFKC')
  if (/(?<!\d)\d{6}\s*[-–]?\s*[1-8]\d{6}(?!\d)|주민\s*(등록)?\s*번호|여권\s*번호/.test(t)) return '주민번호나 여권번호'
  if (/[\w.+-]+@[\w-]+\.[\w.]{2,}|(?:\+\s?82[-. ]?\(?0?\)?\d{1,2}|(?<!\d)0\d{1,2})[-. )]?\s?\d{3,4}[-. ]?\d{4}(?!\d)/.test(t)) return '전화번호나 메일 주소'
  if (/(?:sk-|xai-|AIza|AQ\.|LLM_|sb_secret_|figd_|xox[a-z]-|EAA)[\w.-]{12,}|eyJ[\w-]{10,}\.[\w-]+|비밀번호|비밀\s*키|인증\s*번호/.test(t)) return '열쇠나 비밀번호'
  // '지급여부' · '지원가능' 같은 낱말 속의 급여 · 원가는 넘어간다
  if (/계좌\s*번호|통장\s*사본|(?<![취발지수공])급여(?!부)|월급|연봉|실수령|인건비|노무비|손익|매출액|영업\s*이익|순이익|이윤율|수주액|(?<![지공병직회정학대])원가(?!능)/.test(t)) return '급여나 회사 돈 이야기'
  // '하루 2만 명'처럼 세는 말이 붙으면 금액이 아니다
  if (/(?<![\d,.])\d{1,3}(?:,\d{3}){2,}(?![\d,])|\d[\d,]{3,}\s*원|\d[\d,.]*\s*[십백천]*\s*(?:조|억|만)(?![가-힣]*\s*(?:명|번|회|개|장|건|뷰|분|평|보|부|병|잔|자|팔로|구독|조회|방문))|\$\s?\d[\d,]{3,}/.test(t)) return '금액'
  if (/사업\s*계획서|투자\s*유치|IR\s*자료|계약서|계약\s*금|대외비|내부용/i.test(t)) return '계약이나 사업계획, 투자 자료'
  return null
}

const one = (s: string) => [...s].length === 1
const HIDDEN = /[\p{Cf}\u034f\u115f\u1160\u3164\uffa0\ufe00-\ufe0f]/gu, NUM = /^\d+$/
/** 띄어 쓴 메일 주소. 소문자 주소 끝(com · kr …)이 있고, 점은 붙어 있거나 앞을 띄운 것만 — 'Instagram @the.wkly. AI 포토부스'처럼 문장이 끝나는 점은 주소가 아니다 */
const MAIL = /(?<![\w.+-])([A-Za-z0-9][\w.+-]*)[ \t]*@[ \t]*((?:[A-Za-z0-9-]+(?:\.|[ \t]+\.[ \t]*))+(?:com|net|org|kr|io|me|biz|info|ai|app|dev|shop|store|jp|cn|us|uk|edu|gov))(?![\w-])/gu
/** 한 글자 뒤에 조사나 문장부호만 붙은 토막 ('급 여를' · '(급 여)' · '내부 용입니다') */
const TAIL = /^(?!가[로을는도에])[가-힣](?:[)\]"'”’.,:;!?]|입니다|이다|으로|에서|[을를이가은는의도로에와과만임])+$/u
/** 낱말 끝 한 글자는 문장부호와 '입니다'까지만 ('내부 용도' · '공원 가는 길'은 평범한 말) */
const LAST = /^[가-힣](?:입니다)?[)\]"'”’.,:;!?]*$/u
const lead = (s: string) => s.replace(/^[(["'“‘]+/u, '')
/** 띄어서 숨긴 글을 읽는 방법들. 보이지 않는 글자는 모두 지우고, 빈칸은 숨길 때 쓰는 자리에서만 붙인다:
 * 한 글자씩 띄운 곳('급 여' · '급 여를' · '0 1 0') · 띄어 쓴 메일 주소('abc @ naver . com') · 숫자 사이의 줄표('010 - 1234') · 전화번호 꼴의 점과 괄호('02. 123. 4567' · '+82 (0) 10 …')
 * · 소문자 열쇠 앞머리('sk - proj - …') · 전화번호나 주민번호 꼴의 숫자 묶음 · 낱말 끝 한 글자('매출 액').
 * 낱말 사이의 빈칸이나 기호 둘레를 모두 붙이면 '고급 여행' · '@the.wkly' · 'Help Desk - registration' · 'SK-II-popup-…' · '컷 001 002 003' 같은 평범한 말이 걸린다 */
export function readings(text: string): string[] {
  const clean = text.normalize('NFKC').replace(HIDDEN, '')
  let tight = (clean.includes('@') ? clean.replace(MAIL, (_, a: string, b: string) => a + '@' + b.replace(/\s+/gu, '')).replace(/([\w+-]@[\w-]+(?:\.[\w-]+)*)\.[ \t]+(?=(?:com|net|co|kr|org)(?![\w-]))/gu, '$1.') : clean)
    .replace(/\+\s?82\s*\(\s*0\s*\)\s*/gu, '+82 ').replace(/\(\s*(0\d{1,2})\s*\)\s*(?=\d{3,4}(?!\d))/gu, '$1-')
    .replace(/(?<!\d)(0\d{1,2})\s*[.)]\s*(\d{3,4})\s*[.\-–]?\s*(?=\d{4}(?!\d))/gu, '$1-$2-')
    .replace(/(\d)\s*[-–]\s*(?=\d)/gu, '$1-').replace(/(?<![A-Za-z0-9])(sk|xai|xox[a-z])\s*-\s*/gu, '$1-')
  for (let n = 0; n < 3; n++) tight = tight.replace(/(?<![A-Za-z0-9])((?:sk|xai|xox[a-z])-[A-Za-z0-9-]*[A-Za-z0-9])\s+-\s*|(?<![A-Za-z0-9])((?:sk|xai|xox[a-z])-(?:[A-Za-z0-9]+-)*)\s+(?=[A-Za-z0-9])/gu, (_, a?: string, b?: string) => a ? a + '-' : b!)
  const by = (from: string, glue: (a: string, p: string, i: number, parts: string[]) => boolean) => { const parts = from.split(/\s+/u).filter(Boolean); return parts.reduce((out, p, i) => out + (i && !glue(parts[i - 1], p, i, parts) ? ' ' : '') + p, '') }
  const single = (a: string, p: string) => one(lead(a)) && (one(p) || TAIL.test(p))
  // 숫자 묶음은 0 으로 시작하는 전화번호 꼴(2 ~ 3 · 3 ~ 4 · 4자리)과 주민번호 꼴(6 · 7자리)만 붙인다. '20 30' · '001 002 003' 같은 숫자 나열은 그대로
  const digits = (a: string, p: string, i: number, parts: string[]) => NUM.test(a) && NUM.test(p) && ((/^0\d{1,2}$/.test(a) && /^\d{3,4}$/.test(p) && /^\d{4}$/.test(parts[i + 1] ?? '')) || (/^\d{3,4}$/.test(a) && p.length === 4 && /^0\d{1,2}$/.test(parts[i - 2] ?? '')) || (a.length === 6 && p.length === 7))
  return [...new Set([clean, by(clean, single), by(tight, (a, p, i, parts) => single(a, p) || digits(a, p, i, parts)), by(clean, (a, p) => single(a, p) || LAST.test(p))])]
}
/** 사람이 적은 글과 다른 회사로 넘길 글의 확인. 그대로 한 번, 띄어서 숨긴 글을 붙여서 더 본다 (rules.ts 의 규칙은 그대로) */
export function sealed(text: string): string | null {
  const raw = privateIn(text)
  if (raw) return raw
  for (const t of readings(text)) { const close = privateIn(t); if (close) return '붙여 읽으면 ' + close }
  return null
}
