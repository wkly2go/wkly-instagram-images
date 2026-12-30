// HOW TO 네 코너의 글을 AI 없이 (2026-12-30 대표 '인트라넷의 ai 사용을 최소한으로')
//  - 사실은 홈페이지 팝업 아이템 글에 적힌 문장만 옮긴다. 모자라면 사진에서 어디를 볼지 짚는 정해진 줄로 채운다(그곳에 무엇이 있다고 적지 않음)
//  - 사진을 보지 못하니 번호 자리(spots)는 비워 둔다. 사람이 사진을 누르거나 'AI로 다시 쓰기'를 눌러야 채워진다
//  - 검사는 autoMake.ts howtoIssues 한 곳 (시험 tests/howto-rule.test.ts)
import { popupName, unescape, type HowtoWords, type Item } from './autoMake.ts'

export const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7)
const MONEY = /\d[\d,]*\s*(?:억|만|천)?\s*원(?![형칙본탁래인])|₩\s*\d/

/** 팝업 아이템 글의 문장. 줄 나눔이 없는 글은 첫 문장 앞에 이름과 소제목이 붙어 있어 어디서 나뉘는지 알 수 없으니 뺀다 */
export function itemSentences(summary: string): string[] {
  const text = unescape(summary.replace(/<[^>]*>/g, '\n')).split('▪')[0]
  const joined = !/\n/.test(text.trim())
  return text.split(/\n|(?<=[다요]\.)\s*/).map(x => x.replace(/\s+/g, ' ').trim()).filter((x, i) => x && !(joined && !i) && /[다요]\.?$/.test(x) && !/사진|촬영/.test(x) && !MONEY.test(x) && !/^(?:[이그저]|[이그]는|이를|[이그]곳[은는이가을를에]?|여기\S*|또한?|그리고|하지만)\s/.test(x)).map(x => x.replace(/\.$/, ''))
}
/** '세웠다' → '세웠어요'. 바꾸는 법이 분명한 끝말만, 아니면 빈칸 */
export function polite(s: string): string {
  if (/요$/.test(s)) return s
  const m = /^(.*)([가-힣])다$/s.exec(s)
  if (!m) return ''
  if ((m[2].charCodeAt(0) - 0xac00) % 28 === 20) return `${m[1]}${m[2]}어요`
  return m[2] === '한' ? `${m[1]}해요` : m[2] === '된' ? `${m[1]}돼요` : ''
}
/** 길면 이어진 말의 마지막 토막만. 낱말 가운데나 꾸미는 말, 늘어놓은 이름의 쉼표에서는 자르지 않는다 */
export function shortLine(s: string, max: number): string {
  const all = polite(s)
  if (!all || all.length <= max) return all
  const words = all.split(' ')
  for (let i = 1; i < words.length; i++) if (/(?:며|(?:하|우|두|놓|걸|넣|이|들|달|쌓|미|리|기|치|[있었았했였])고),?$|(?:지만|는데|[어아해]서),$/.test(words[i - 1])) { const rest = words.slice(i).join(' '); if (rest.length <= max && rest.length > 5) return rest }
  return ''
}
// 사진을 보지 않고 붙이는 이름이라 그 분류의 어느 사진에나 맞는 말만 쓴다
const NAMES: Record<string, string[]> = {
  PLAY: ['이벤트존', '이벤트 자리', '이벤트 코너', '행사 자리'],
  'PHOTO ZONE': ['포토존', '사진 찍는 자리', '포토존 자리', '포토존 모습'],
  DISPLAY: ['진열한 모습', '물건 놓는 법', '진열 방식', '보여 주는 법'],
  ENTRANCE: ['입구와 간판', '간판과 입구', '이름을 알리는 곳', '입구와 사인'],
}
const LABELS: Record<string, string[]> = { PLAY: ['시작', '안내', '나가는 곳'], 'PHOTO ZONE': ['서는 곳', '배경', '소품'], DISPLAY: ['윗단', '눈높이', '아랫단'], ENTRANCE: ['간판', '입구', '길목'] }
const LOOK: Record<string, string[]> = {
  PLAY: ['어디서 시작하는지 봐요', '기다리는 자리를 봐요', '손이 닿는 높이를 봐요', '안내 글의 자리를 봐요', '몇 명이 함께 하는지 봐요', '끝나고 나가는 길을 봐요', '직원이 서는 자리를 봐요', '옆 사람과의 간격을 봐요', '설명 없이 아는지 봐요', '다음 코너로 가는 길을 봐요', '멀리서도 보이는지 봐요', '짐을 둘 곳이 있는지 봐요'],
  'PHOTO ZONE': ['어디에 서는지 봐요', '뒤에 놓인 것을 봐요', '빛이 오는 쪽을 봐요', '찍는 사람의 자리를 봐요', '이름이 함께 나오는지 봐요', '기댈 곳이 있는지 봐요', '함께 찍을 소품을 찾아봐요', '옆이 같이 찍히는지 봐요', '기다리는 자리를 봐요', '세로로 찍기 좋은지 봐요', '바닥까지 나오는지 봐요', '멀리서도 보이는지 봐요'],
  DISPLAY: ['눈높이에 놓인 것을 봐요', '맨 위와 맨 아래를 봐요', '물건 사이의 간격을 봐요', '이름표가 붙은 자리를 봐요', '색을 어떻게 나눴는지 봐요', '앞줄과 뒷줄을 봐요', '조명이 닿는 곳을 봐요', '손으로 집기 쉬운지 봐요', '가장 크게 보이는 것을 봐요', '비워 둔 자리를 봐요', '지나가는 폭을 봐요', '멀리서도 보이는지 봐요'],
  ENTRANCE: ['이름이 어디에 있는지 봐요', '문이 열린 쪽을 봐요', '길에서 먼저 보이는 것을 봐요', '기다리는 자리를 봐요', '안이 얼마나 보이는지 봐요', '간판의 높이를 봐요', '바닥과 벽의 색을 봐요', '운영 시간 안내를 찾아봐요', '들어가는 폭을 봐요', '밤에도 보일지 봐요', '옆 가게와의 차이를 봐요', '들어가는 방향을 봐요'],
}
const FOOT = ['사진에서 볼 곳을 번호로 짚었어요', '다음 팝업 준비에 참고하세요', '자리와 순서를 함께 보세요', '저장해 두고 현장에서 견주세요', '네 곳을 나란히 놓고 보세요', '번호를 따라 하나씩 보세요']

/** 제목 첫 줄: 팝업 이름의 앞 낱말들 */
function brand(title: string, n: number): string {
  const words = popupName(title).replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim().split(' ')
  let out = ''
  for (const w of words) { const next = out ? `${out} ${w}` : w; if (next.length > 12) break; out = next }
  // 이름이 길어 잘렸는데 꾸미는 말에서 끝나면 쓰지 않는다 (온 이름은 장 아래에 따로 적힌다)
  if (out !== words.join(' ') && /[의을를은는이가진한과와]$/.test(out)) return `${n}번째 팝업`
  return out.replace(/\s+(?:X|x|×|&|·)$/, '') || `${n}번째 팝업`
}
export function ruleHowto(form: string, day: string, items: Item[]): HowtoWords {
  const seed = hash(`${day} ${form}`), look = LOOK[form], names = NAMES[form]
  let at = seed % look.length
  return {
    foot: FOOT[seed % FOOT.length], cover: { labels: LABELS[form], spots: [] },
    corners: items.map((x, i) => {
      const own = [...new Set(itemSentences(x.summary).map(s => shortLine(s, 22)).filter(Boolean))].slice(0, 3)
      while (own.length < 3) own.push(look[at++ % look.length])
      return { title: `${brand(x.title, i + 1)}\n${names[(seed + i) % names.length]}`, lines: own, spots: [] }
    }),
  }
}
