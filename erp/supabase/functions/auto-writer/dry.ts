// 존댓말 자료를 매거진 문장('~다')으로 (2026-12-31 대표 '기사 제작 … 퀼리티 고도화')
//  - 끝말만 바꾼다. 뜻을 바꾸거나 보태지 않고, 바꾸는 법을 모르는 끝말은 빈칸을 돌려줘 쓰지 않게 한다
/** 'ㅂ니다' 앞의 '하'가 상태를 말하는 낱말 ('적합합니다' → '적합하다'). 나머지는 '한다' */
const STATE = /(?:적합|필요|분명|유리|중요|유용|가능|단순|편리|충분|자연스럽|다양|간단|넉넉|선명|안전|적당|비슷|동일|독특|풍부|특별|효율적|효과적|명확|뚜렷)하$/
/** 받침이 있는 동사 ('맞습니다' → '맞는다') */
const ACT = /(?:맞|돕|얻|갖|읽|먹|찍|넣|놓|쌓|닿|앉|걷|찾|받|잡|묶|남)$/
const batchim = (c: string) => (c.charCodeAt(0) - 0xac00) % 28, put = (c: string, n: number) => String.fromCharCode(c.charCodeAt(0) - batchim(c) + n)
const hangul = (c?: string) => !!c && c >= '가' && c <= '힣'
export function dry(sentence: string): string {
  const t = sentence.trim().replace(/[.。]$/, '')
  if (/습니다$/.test(t)) { const s = t.slice(0, -3); return `${s}${ACT.test(s) ? '는' : ''}다.` }
  if (/니다$/.test(t)) {
    const c = t.at(-3), head = t.slice(0, -3)
    if (!hangul(c) || batchim(c!) !== 17) return ''
    const stem = `${head}${put(c!, 0)}`
    // '공간입니다' 는 '공간이다', '보입니다' 는 '보인다'
    if (c === '입' && !/(?:보|높|줄|붙|모|움직|들|쓰|녹|섞|먹|기울)$/.test(head)) return `${head}이다.`
    if (c === '닙') return `${head}니다.`
    if (STATE.test(stem) || /(?:크|바쁘|예쁘|빠르|다르|아니)$/.test(stem)) return `${stem}다.`
    // '만듭니다' · '엽니다' 는 ㄹ 이 빠진 꼴이라 끝말이 같다
    return `${head}${put(c!, 4)}다.`
  }
  // 권하는 말은 일러 주는 말로 ('준비하세요' → '준비한다')
  const ask = /^(.*?)(으?)세요$/s.exec(t)
  if (ask) { const c = ask[1].at(-1); return !hangul(c) ? '' : ask[2] ? `${ask[1]}는다.` : batchim(c!) ? '' : `${ask[1].slice(0, -1)}${put(c!, 4)}다.` }
  return /다$/.test(t) ? `${t}.` : /[요까죠]$/.test(t) ? '' : t
}
