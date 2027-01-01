// 배포 전 법률 검토의 항목과 글 점검. 가이드라인 글은 legal.ts (이 파일은 첫 화면 묶음에 들 수 있어 짧게 둔다)
// 필요한 항목(needs)은 DB 의 private.legal_needs 와 같아야 한다 (시험 legal.test.ts 가 확인).

export type CheckKey = 'face' | 'image' | 'mark' | 'sound' | 'text' | 'ad'
/** later 는 공식 키비주얼을 먼저 올리고 허락은 올린 뒤에 받는 것. 팝업 스케줄 글과 팝업순례의 사진에만(DB 가 다시 확인) */
export type Answer = 'ok' | 'none' | 'later'
export type Answers = Partial<Record<CheckKey, Answer>>
/** none 은 '해당 없음' 단추의 글. 비어 있으면 반드시 확인해야 하는 항목 */
export const CHECKS: { key: CheckKey; name: string; line: string; none: string }[] = [
  { key: 'face', name: '사람', line: '알아볼 수 있는 사람은 쓰는 범위까지 동의를 받았거나 얼굴을 가렸습니다.', none: '사람 없음' },
  { key: 'image', name: '사진과 영상', line: '우리가 찍었거나, 허락을 받았거나, 이용 조건을 확인한 자료입니다.', none: '사진 없음' },
  { key: 'mark', name: '작품과 로고', line: '작품, 캐릭터, 로고는 현장을 알리는 만큼만 보이고 장식으로 쓰지 않았습니다.', none: '나오지 않음' },
  { key: 'sound', name: '음악과 목소리', line: '음악은 이용 조건을 확인한 곡이고, 실제 사람의 목소리를 흉내 내지 않았습니다.', none: '소리 없음' },
  { key: 'text', name: '글과 출처', line: '사실을 우리 문장으로 썼고, 옮긴 말과 사진에는 출처를 적었습니다.', none: '' },
  { key: 'ad', name: '협찬 표시', line: '받은 돈, 물건, 음식, 장소가 있으면 첫 줄에 적었습니다.', none: '받은 것 없음' },
]

/** 그 종류에 꼭 답해야 하는 항목. DB private.legal_needs 와 같아야 함 */
export const needs = (kind: string): CheckKey[] =>
  CHECKS.map((c) => c.key).filter((k) => k !== 'sound' || kind === '릴스' || kind === '스토리')

/** 다 답했는지. film 은 피드에 영상이 든 편(음악도 물음) */
export const legalDone = (kind: string, a: Answers, film = false): boolean =>
  (film ? CHECKS.map((c) => c.key) : needs(kind)).every((k) => a[k] === 'ok' || (a[k] === 'none' && k !== 'text') || (a[k] === 'later' && k === 'image'))

/** 글에서 저절로 찾는 것: stop 이 있으면 배포하지 못하고, warn 은 알리기만 함. 찾지 못했다고 괜찮은 것은 아님 */
export function legalScan(text: string): { stop: string[]; warn: string[] } {
  const stop: string[] = []
  const warn: string[] = []
  const t = text.replace(/<[^>]+>/g, ' ')
  if (/팝플리|popply|popga|(^|[^가-힣A-Za-z])팝가(?!수|요|락)/i.test(t)) stop.push('팝플리나 팝가가 글에 있습니다. 인용하지 않기로 한 자료입니다.')
  if (/재판매\s*(및|와|·)?\s*DB\s*(사용\s*)?금지|무단\s*전재/i.test(t)) stop.push("'재판매 및 DB 금지'나 '무단 전재' 글귀가 있습니다. 다시 쓰지 못하는 자료입니다.")
  if (/(출처|사진|이미지)\s*[:：·|]?\s*(구글|네이버\s*(이미지|검색)|인터넷|핀터레스트|온라인\s*커뮤니티)/.test(t)) stop.push('출처에 검색 사이트만 적혀 있습니다. 사진 주인의 이름이 필요합니다.')
  if (/01[016789][-. ]?\d{3,4}[-. ]?\d{4}/.test(t)) stop.push('개인 휴대폰 번호가 글에 있습니다.')
  if (/저작권.{0,12}(문제|요청).{0,16}(삭제|내리)/.test(t)) warn.push("'문제가 되면 삭제하겠다'는 글은 허락을 대신하지 못합니다.")
  const first = text.replace(/<(br|\/p|\/h\d|\/div|\/li)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').split('\n').map((x) => x.trim()).filter(Boolean)
  if (/(협찬|제공)\s*받(았|은|아)|유료\s*광고/.test(t) && !/(협찬|제공)\s*받(았|은|아)|유료\s*광고|광고/.test(first[0] ?? '')) warn.push('받은 것을 적은 줄이 첫 줄이 아닙니다. 협찬이나 제공이면 첫 줄로 옮깁니다.')
  if (/(최초|유일|국내\s*1위|세계\s*1위)/.test(t)) warn.push("'최초', '유일', '1위'가 있습니다. 근거가 있는지 봅니다.")
  return { stop, warn }
}

/** 함께 나갈 홈페이지 글을 점검할 글자로 */
export const homeText = (p: { caption: string; rows: { html: string }[] } | null | undefined): string => (p ? p.rows.map((r) => r.html).join('\n') : '')

/** 배포를 막은 까닭 (DB 오류 글과 같음) */
export const LEGAL_STOP = '법률 검토를 마친 뒤에 배포할 수 있습니다.'
