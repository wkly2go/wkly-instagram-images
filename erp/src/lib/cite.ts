// 인용 관리: 매체에 줄 숫자 · 옮겨 쓸 문장 · 글 점검 · 보낼 글 (2026-12-26 · 화면 components/studio/CitePanel.tsx)
//  숫자는 홈페이지 기록에서 매일 저절로 계산한다. 표본이 적거나 사람이 아직 검토하지 않은 숫자는 문장을 내주지 않는다
export type CiteLang = 'ko' | 'en' | 'ja' | 'zh-tw'
export const CITE_LANGS: [CiteLang, string][] = [['ko', '한국어'], ['en', '영어'], ['ja', '일본어'], ['zh-tw', '중국어 번체']]
export interface CitePost { board: string; idx: number; title: string; at: string | null; ai: number; num: boolean; src: boolean; dated: boolean }
export interface CiteDay {
  day: string
  ai: { d: string; who: string; n: number }[]
  popups: { from: string; n: number; median: number | null; short: number; friday: number; areas: { area: string; n: number; median: number }[] }
  scenes: { n: number; photo: number; facade: number; desk: number; event: number }
  fees: { n: number; fee: number }
  posts: CitePost[]
}
export interface CiteMention { id: string; url: string; media: string; title: string | null; abroad: boolean; how: '링크' | '이름만' | null; status: '확인 필요' | '인용' | '아님'; found_by: '직접' | '기사 검색' | '방문 기록'; seen_on: string | null; alive: boolean | null }
export type OutletStatus = '후보' | '보냄' | '실림' | '보류'
export interface CiteOutlet { id: string; name: string; abroad: boolean; lang: CiteLang; why: string; proof_url: string | null; contact_url: string | null; rank: number; status: OutletStatus; sent_on: string | null; followed_on: string | null; note: string | null }
export interface CiteSetup { name_en?: string; page_url?: string; scenes_ok?: boolean }
type Part = { ok: boolean; error?: string; added?: number }
export interface CiteStatus { setup: CiteSetup; info: { ran_at: string; home?: Part; news?: Part; recheck?: Part } | null }
export interface CiteLook { url: string; media: string; title: string; abroad: boolean; how: '링크' | '이름만' | null }

export interface CiteFact { key: string; label: string; value: string; basis: string; ready: boolean; wait?: string; say: (lang: CiteLang) => string }
/** 이보다 적으면 매체에 내놓지 않는다 */
export const ENOUGH = 100, ENOUGH_AREA = 50, ENOUGH_FEES = 30
export const NAME_EN = 'The WKLY'
const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0)
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const AREA_OUT: Record<string, [string, string, string]> = { 성수: ['Seongsu', '聖水', '聖水'], 홍대: ['Hongdae', '弘大', '弘大'], 여의도: ['Yeouido', '汝矣島', '汝矣島'], 용산: ['Yongsan', '龍山', '龍山'], 잠실: ['Jamsil', '蚕室', '蠶室'], 강남: ['Gangnam', '江南', '江南'], 도심: ['Downtown Seoul', 'ソウル都心', '首爾市中心'] }
export function dayIn(day: string, lang: CiteLang) {
  const [y, m, d] = day.split('-').map(Number)
  return lang === 'ko' ? `${y}년 ${m}월 ${d}일` : lang === 'en' ? `${MONTHS[m - 1]} ${d}, ${y}` : `${y}年${m}月${d}日`
}
export function citeFacts(x: CiteDay, setup: CiteSetup): CiteFact[] {
  const name = setup.name_en || NAME_EN, p = x.popups, s = x.scenes, n = p.n.toLocaleString('ko-KR'), few = (have: number, need: number) => (have >= need ? undefined : `표본 ${have}곳. ${need}곳부터 씁니다`)
  const make = (key: string, label: string, value: string, count: number, need: number, basis: string, lines: Record<CiteLang, string>, review = false): CiteFact => {
    const wait = few(count, need) ?? (review && !setup.scenes_ok ? '설치물 분류를 한 번 검토한 뒤 씁니다' : undefined)
    return { key, label, value, basis, ready: !wait, wait, say: lang => ({ ko: `${lines.ko}(${dayIn(x.day, 'ko')} 기준)`, en: `${lines.en} (as of ${dayIn(x.day, 'en')})`, ja: `${lines.ja}(${dayIn(x.day, 'ja')}時点)`, 'zh-tw': `${lines['zh-tw']}(截至${dayIn(x.day, 'zh-tw')})` })[lang] }
  }
  const pop = (key: string, label: string, value: string, lines: Record<CiteLang, string>) => make(key, label, value, p.n, ENOUGH, `최근 90일에 시작한 서울 팝업 ${n}곳`, lines)
  const out: CiteFact[] = []
  if (p.median !== null) {
    const m = Math.round(p.median), sh = pct(p.short, p.n), fr = pct(p.friday, p.n)
    out.push(pop('stay', '서울 팝업 운영 기간', `중앙값 ${m}일`, {
      ko: `더위클리가 확인한 서울 팝업 ${n}곳의 운영 기간 중앙값은 ${m}일이다`, en: `The median run of ${n} Seoul pop-ups listed by ${name} was ${m} days`,
      ja: `${name}が確認したソウルのポップアップ${n}件の開催期間は中央値で${m}日だった`, 'zh-tw': `${name}確認的${n}個首爾快閃店,營運天數中位數為${m}天` }))
    out.push(pop('short', '일주일 안에 끝나는 팝업', `${sh}%`, {
      ko: `더위클리가 확인한 서울 팝업 ${n}곳 중 ${sh}%는 7일 이하로 열렸다`, en: `${sh}% of ${n} Seoul pop-ups listed by ${name} ran for seven days or less`,
      ja: `${name}が確認したソウルのポップアップ${n}件のうち${sh}%は開催期間が7日以下だった`, 'zh-tw': `${name}確認的${n}個首爾快閃店中,${sh}%營運7天以內` }))
    out.push(pop('friday', '금요일에 여는 팝업', `${fr}%`, {
      ko: `더위클리가 확인한 서울 팝업 ${n}곳 중 ${fr}%는 금요일에 문을 열었다`, en: `${fr}% of ${n} Seoul pop-ups listed by ${name} opened on a Friday`,
      ja: `${name}が確認したソウルのポップアップ${n}件のうち${fr}%は金曜日に始まった`, 'zh-tw': `${name}確認的${n}個首爾快閃店中,${fr}%在星期五開幕` }))
    const a = p.areas.find(r => AREA_OUT[r.area])
    if (a) {
      const [en, ja, zh] = AREA_OUT[a.area], am = Math.round(a.median)
      out.push(make('area', `${a.area} 팝업 운영 기간`, `중앙값 ${am}일`, a.n, ENOUGH_AREA, `최근 90일에 시작한 ${a.area} 팝업 ${a.n}곳`, {
        ko: `더위클리가 확인한 ${a.area} 팝업 ${a.n}곳의 운영 기간 중앙값은 ${am}일이다`, en: `The median run of ${a.n} pop-ups in ${en} listed by ${name} was ${am} days`,
        ja: `${name}が確認した${ja}のポップアップ${a.n}件の開催期間は中央値で${am}日だった`, 'zh-tw': `${name}確認的${a.n}個${zh}快閃店,營運天數中位數為${am}天` }))
    }
  }
  const scene = (key: string, label: string, k: number, [ko, en, ja, zh]: string[]) => out.push(make(key, label, `${pct(k, s.n)}%`, s.n, ENOUGH, `사진 8장 이상으로 기록한 팝업 ${s.n}곳 중 ${k}곳`, {
    ko: `더위클리가 사진으로 기록한 팝업 ${s.n}곳 중 ${pct(k, s.n)}%에 ${ko} 있었다`, en: `${pct(k, s.n)}% of ${s.n} pop-ups photographed by ${name} had ${en}`,
    ja: `${name}が撮影したポップアップ${s.n}件のうち${pct(k, s.n)}%に${ja}があった`, 'zh-tw': `${name}拍攝記錄的${s.n}個快閃店中,${pct(k, s.n)}%設有${zh}` }, true))
  if (s.n) {
    scene('photo', '포토존을 둔 팝업', s.photo, ['포토존이', 'a photo zone', 'フォトゾーン', '拍照區'])
    scene('facade', '외부 파사드를 만든 팝업', s.facade, ['따로 만든 외부 파사드가', 'a custom facade', '専用の外装', '特製外牆'])
    scene('desk', '안내 데스크를 둔 팝업', s.desk, ['안내 데스크가', 'an information desk', '案内デスク', '服務台'])
  }
  const f = x.fees
  // 대관료 값은 공간마다 다시 확인해야 해서 여기서 계산하지 않는다. 얼마나 모였는지만 보인다
  out.push({ key: 'fee', label: '1평당 하루 대관료', value: '준비 중', basis: `공간 ${f.n}곳 중 대관료가 적힌 곳 ${f.fee}곳`, ready: false, wait: f.fee < ENOUGH_FEES ? `${ENOUGH_FEES}곳을 확인하면 낼 수 있습니다` : '공간마다 대관료를 다시 확인해 주세요', say: () => '' })
  return out
}

const BOARD: Record<string, string> = { schedule: '팝업 일정', trend: '트렌드', interview: '인터뷰', space: '공간' }
export const boardName = (b: string) => BOARD[b] ?? b
export const postUrl = (p: Pick<CitePost, 'board' | 'idx'>) => `https://www.thewklyn.com/${p.board}/?bmode=view&idx=${p.idx}`
/** 글 앞부분(500자)에 없는 것. 공간 글은 우리가 확인한 정보라 바깥 출처를 묻지 않는다 */
export function lacks(p: CitePost): string[] {
  return [!p.num && '숫자', !p.dated && '날짜', !p.src && p.board !== 'space' && '출처'].filter((t): t is string => !!t)
}
/** AI 가 이미 보내 주는 글부터, 그다음 새 글 */
export const postsToFix = (posts: CitePost[]) => posts.filter(p => lacks(p).length).sort((a, b) => b.ai - a.ai || lacks(b).length - lacks(a).length || (b.at ?? '').localeCompare(a.at ?? ''))
const back = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) - n * 86400_000).toISOString().slice(0, 10)
/** 오늘은 아직 다 모이지 않아 뺀 지난 7일과 그 앞 7일. 기록이 없는 앞주는 null */
export function aiWeeks(x: CiteDay): { now: number; before: number | null; who: [string, number][] } {
  const from = back(x.day, 7), old = back(x.day, 14), days = new Set(x.ai.map(a => a.d))
  const sum = (f: (d: string) => boolean) => x.ai.filter(a => f(a.d)).reduce((n, a) => n + a.n, 0)
  const who = new Map<string, number>()
  for (const a of x.ai) if (a.d >= from && a.d < x.day) who.set(a.who, (who.get(a.who) ?? 0) + a.n)
  return { now: sum(d => d >= from && d < x.day), before: days.has(old) || days.has(back(x.day, 13)) ? sum(d => d >= old && d < from) : null, who: [...who].sort((a, b) => b[1] - a[1]) }
}
/** 보낸 지 3일이 지났고 다시 보낸 적이 없으면 한 번만 권한다. 2주가 지나면 그만둔다 */
export const followUp = (o: CiteOutlet, today: string) => o.status === '보냄' && !!o.sent_on && !o.followed_on && o.sent_on <= back(today, 3) && o.sent_on >= back(today, 14)

/** 매체에 보낼 짧은 글. 사람이 복사해 직접 보낸다 */
export function pitch(o: Pick<CiteOutlet, 'name' | 'lang'>, f: CiteFact, setup: CiteSetup, again = false): { subject: string; body: string } {
  const name = setup.name_en || NAME_EN, page = setup.page_url || 'https://www.thewklyn.com/', say = f.say(o.lang)
  const t = {
    ko: { subject: `[자료] ${f.label}: ${f.value}`, body: [`${o.name} 담당자님께`, again ? '며칠 전 보내 드린 자료를 한 번 더 전해 드립니다. 이번이 마지막 안내입니다.' : '팝업 공간을 기록하는 매거진 더위클리입니다. 기사에 쓰실 수 있는 숫자가 있어 보내 드립니다.', `${say}.`, `기준: ${f.basis}. 서울 전체가 아니라 더위클리가 직접 확인한 곳만 센 숫자입니다.`, `출처를 ‘더위클리’로 적고 아래 주소를 함께 달아 주시면 자유롭게 쓰실 수 있습니다.\n${page}`, '표나 사진이 필요하시면 이 메일에 답해 주세요.'] },
    en: { subject: `Data on Seoul pop-ups from ${name}`, body: [`Dear ${o.name} team,`, again ? 'I am following up once on the figure I sent a few days ago.' : `${name} is a Seoul magazine that documents pop-up spaces. Here is a figure you are welcome to use.`, `${say}.`, `It covers only the pop-ups we checked ourselves, not every pop-up in Seoul.`, `Please credit ${name} and link to:\n${page}`, 'Reply to this email if you need a table or photos.'] },
    ja: { subject: `ソウルのポップアップに関するデータ(${name})`, body: [`${o.name} ご担当者様`, again ? '先日お送りしたデータについて、一度だけ再度ご連絡いたします。' : `ポップアップ空間を記録するソウルのマガジン${name}です。記事にお使いいただけるデータをお送りします。`, `${say}。`, 'ソウル全体ではなく、当誌が直接確認した件数のみの集計です。', `出典を「${name}」と記載し、下記リンクを添えていただければ自由にお使いいただけます。\n${page}`, '表や写真が必要な場合は、このメールにご返信ください。'] },
    'zh-tw': { subject: `首爾快閃店資料(${name})`, body: [`${o.name} 編輯您好`, again ? '關於幾天前寄出的資料,謹此再次聯絡一次。' : `我們是記錄快閃店空間的首爾雜誌${name},提供一項可用於報導的數據。`, `${say}。`, '此數據僅計算本刊親自確認的快閃店,並非首爾全部。', `歡迎自由引用,請註明來源「${name}」並附上連結:\n${page}`, '如需表格或照片,請直接回覆此信。'] },
  }[o.lang]
  return { subject: t.subject, body: t.body.join('\n\n') }
}
