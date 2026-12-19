// 회의록의 '할 일' 줄 → 할 일 (2026-12-19 · 타사 장점 B1). AI 없음 — 줄을 읽어 담당 · 기한을 짐작만 하고, 만들기 전에 사람이 고침.
export interface TodoLine {
  /** 회의록 안에서 이 줄을 가리키는 표 (같은 줄은 늘 같은 값 → 두 번 만들지 않음) */
  key: string
  raw: string
  title: string
  assignee_id: string | null
  due_date: string | null
}
export interface Person { id: string; name: string }

const HEAD_RE = /^(할\s*일|해야\s*할\s*일|다음\s*할\s*일|후속\s*조치|후속\s*작업|액션\s*아이템|action\s*items?|to-?\s?dos?|next\s*steps?)(\s*[(（][^)）]*[)）])?\s*[:：]?\s*$/i
const SECTION_RE = /^(일시|장소|참석|참석자|안건|논의\s*내용|논의|결정\s*사항|결정|비고|메모|요약|다음\s*회의)\s*[:：]/
const BULLET_RE = /^\s*(?:[-·•*▪■□☐✓✔]|\[\s?[xX✓]?\s?\]|\d{1,2}[.)]|[①-⑳])\s*/
const DOW: Record<string, number> = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 }

const clean = (l: string) => l.replace(/^[#■\s]+/, '').replace(/\*\*/g, '').trim()
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const day = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d) }

/** 줄 안의 기한 → [날짜, 그 글자]. today = 'YYYY-MM-DD' */
export function dueIn(line: string, today: string): { date: string; text: string } | null {
  const t = day(today)
  let m = /(20\d{2})[-./]\s?(\d{1,2})[-./]\s?(\d{1,2})/.exec(line)
  if (m) { const d = new Date(+m[1], +m[2] - 1, +m[3]); if (d.getMonth() === +m[2] - 1) return { date: iso(d), text: m[0] } }
  m = /(?<![\d.])(\d{1,2})\s?(?:월\s?|[./])\s?(\d{1,2})(?:일)?(?![\d.]*\d)/.exec(line)
  // '1.2' 같은 소수 · 버전 번호와 헷갈리지 않게: 점으로 쓴 날짜는 일이 두 자리이거나 '~' · '까지' · '일'이 붙었을 때만
  const dotted = !!m && /^\d{1,2}\s?\.\s?\d{1,2}$/.test(m[0])
  const sure = !!m && (!dotted || m[2].length === 2 || /~\s?$/.test(line.slice(0, m.index)) || /^\s?(까지|\(?[일월화수목금토]\)|일)/.test(line.slice(m.index + m[0].length)))
  if (m && sure && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) {
    let d = new Date(t.getFullYear(), +m[1] - 1, +m[2])
    if (d.getMonth() !== +m[1] - 1) return null
    // 두 달 넘게 지난 날짜면 내년으로 봄 (12월 회의의 '1/10')
    if (t.getTime() - d.getTime() > 60 * 86_400_000) d = new Date(t.getFullYear() + 1, +m[1] - 1, +m[2])
    return { date: iso(d), text: m[0] }
  }
  m = /(오늘|내일|모레)(?:\s?(?:까지|중))?/.exec(line)
  if (m) { const d = new Date(t); d.setDate(d.getDate() + (m[1] === '오늘' ? 0 : m[1] === '내일' ? 1 : 2)); return { date: iso(d), text: m[0] } }
  m = /(이번\s?주|다음\s?주|차주|금주)?\s?([일월화수목금토])요일(?:\s?까지)?/.exec(line)
  if (m) {
    const want = DOW[m[2]]
    const d = new Date(t)
    const next = /다음|차주/.test(m[1] ?? '')
    // 이번 주(월~일) 안의 그 요일 · '다음 주'면 한 주 뒤 · 말이 없는데 이미 지난 요일이면 다음 주
    const mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7))
    d.setTime(mon.getTime()); d.setDate(mon.getDate() + ((want + 6) % 7) + (next ? 7 : 0))
    if (!m[1] && d.getTime() < t.getTime()) d.setDate(d.getDate() + 7)
    return { date: iso(d), text: m[0].trim() }
  }
  m = /(이번\s?주|금주|다음\s?주|차주)(?:\s?(?:까지|중|내))/.exec(line)
  if (m) { const mon = new Date(t); mon.setDate(t.getDate() - ((t.getDay() + 6) % 7)); mon.setDate(mon.getDate() + 4 + (/다음|차주/.test(m[1]) ? 7 : 0)); return { date: iso(mon), text: m[0] } }
  return null
}

/** 줄 안의 담당자 → [사람, 그 글자]. 이름 전체가 먼저 · 세 글자 이름은 성을 뗀 두 글자(한 사람만 맞을 때)도 */
export function assigneeIn(line: string, people: readonly Person[]): { id: string; text: string } | null {
  const full = people.filter(p => p.name.length >= 2 && line.includes(p.name)).sort((a, b) => line.indexOf(a.name) - line.indexOf(b.name))[0]
  if (full) return { id: full.id, text: full.name }
  const given = people.filter(p => /^[가-힣]{3}$/.test(p.name)).map(p => ({ p, g: p.name.slice(1) }))
  const hit = given.filter(x => new RegExp(`(^|[^가-힣])${x.g}(님|씨|이|가|은|는|에게|[^가-힣]|$)`).test(line))
  if (hit.length === 1 && given.filter(x => x.g === hit[0].g).length === 1) return { id: hit[0].p.id, text: hit[0].g }
  return null
}

const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36) }

/** 회의록 글에서 '할 일' 묶음의 줄들 */
export function parseMeetingTodos(text: string | null | undefined, people: readonly Person[], today: string): TodoLine[] {
  if (!text) return []
  const body = text.split(/\n─{3,}.*받아쓰기 원문/)[0]
  const out: TodoLine[] = []
  const seen = new Set<string>()
  let inside = false
  for (const rawLine of body.split(/\r?\n/)) {
    const line = clean(rawLine)
    if (HEAD_RE.test(line)) { inside = true; continue }
    if (!inside) continue
    if (!line) continue
    // 다음 묶음(결정 사항: · ## 제목 · ──── 선)이 나오면 끝
    if (SECTION_RE.test(line) || /^─{3,}/.test(line) || (/^#{1,4}\s/.test(rawLine.trim()) && !BULLET_RE.test(rawLine))) { inside = false; continue }
    // 들여쓴 아랫줄(하위 항목)은 윗줄의 설명이라 건너뜀
    if (/^\s{3,}\S/.test(rawLine) && out.length) continue
    const item = line.replace(BULLET_RE, '').trim()
    if (item.length < 2 || /^[-–—.·\s]+$/.test(item)) continue
    const key = hash(item.replace(/\s+/g, ' '))
    if (seen.has(key)) continue
    seen.add(key)
    const who = assigneeIn(item, people)
    const due = dueIn(item, today)
    let title = item
    if (due) title = title.replace(due.text, ' ')
    if (who) title = title.replace(new RegExp(`(담당\\s*[:：]?\\s*)?${who.text}(\\s?(님|씨|선임|주임|대리|과장|팀장|대표))?`), ' ')
    title = title.replace(/[(（[]\s*[·,/~\s-]*\s*[)）\]]/g, ' ').replace(/\s{2,}/g, ' ').replace(/^[\s:：·,/~–—-]+|[\s:：·,/~–—-]+$/g, '').trim()
    if (title.length < 2) title = item
    out.push({ key, raw: item, title: title.slice(0, 200), assignee_id: who?.id ?? null, due_date: due?.date ?? null })
    if (out.length >= 40) break
  }
  return out
}

/** 이 회의록의 이 줄로 만든 할 일의 표 (tasks.origin_ref) */
export const meetingRef = (approvalId: string, key: string) => `meeting:${approvalId}:${key}`
export const meetingRefPrefix = (approvalId: string) => `meeting:${approvalId}:`
