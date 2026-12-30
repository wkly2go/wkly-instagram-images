// 화이트보드 '회의 녹음' 규칙 (2026-12-21 대표 '회의록 작성을 위한 저장 기능과 녹음 기능을 만들어')
//  자동으로 이어지는 것: 녹음 → (끝내면) 프로젝트 드라이브 01.협의자료/03.회의록/<YYMMDD>_회의 에 녹음 · 받아쓴 글 저장
//   → 누르면 보드에 회의록 슬라이드 · 보고 · 결재 '회의록'(할 일 만들기는 거기서 고름 — MeetingTodos)
//  받아쓰기는 브라우저 음성 인식(무료 · 크롬 · 사파리) — 사람이 고쳐 쓰는 초안. AI 정리는 붙이지 않음(누를 때만 쓰는 기존 '회의록 AI'는 결재 화면에)
//  순수 함수만 (시험 tests/board-meeting.test.ts)
import { installDevice } from './installDevice.ts'
import type { SlideSpec } from './slideMaker.ts'

export interface MeetingFields {
  title: string
  where: string
  who: string
  agenda: string
  decisions: string
  todos: string
  transcript: string
}
export const emptyMeeting = (title = ''): MeetingFields => ({ title, where: '', who: '', agenda: '', decisions: '', todos: '', transcript: '' })

/** 아이패드 · 아이폰(크롬도 속은 사파리)은 음성 인식을 켜면 녹음 마이크가 음소거됨 — 받아쓰기를 켜지 않고 녹음만 (2026-12-30) */
export const recordOnly = (ua: string, touchPoints: number): boolean => ['ipad', 'iphone'].includes(installDevice(ua, touchPoints))

const pad = (n: number) => String(n).padStart(2, '0')
/** 한국 시각 조각 */
const kst = (ms: number) => { const d = new Date(ms + 9 * 3600_000); return { y: d.getUTCFullYear(), m: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes() } }
/** 한국 날짜 YYYYMMDD (드라이브 날짜 폴더) */
export const meetingDay = (ms: number) => { const t = kst(ms); return `${t.y}${pad(t.m)}${pad(t.d)}` }
/** 회의 일시 글 '2026-12-21 15:30' */
export const meetingWhen = (ms: number) => { const t = kst(ms); return `${t.y}-${pad(t.m)}-${pad(t.d)} ${pad(t.h)}:${pad(t.mi)}` }
/** 녹음 시간 글 '32분' · '1시간 5분' · 1분 안은 '1분 미만' */
export function durationLabel(sec: number): string {
  const m = Math.floor(Math.max(0, sec) / 60)
  if (m < 1) return '1분 미만'
  return m >= 60 ? `${Math.floor(m / 60)}시간${m % 60 ? ` ${m % 60}분` : ''}` : `${m}분`
}
/** 녹음 파일 확장자 (브라우저가 고른 형식) */
export function extOfMime(mime: string): string {
  if (/mp4|m4a|aac/i.test(mime)) return 'm4a'
  if (/ogg/i.test(mime)) return 'ogg'
  if (/wav/i.test(mime)) return 'wav'
  return 'webm'
}
/** 드라이브에 둘 파일 이름 — 같은 날 여러 회의도 시각으로 나뉨 (새 파일만 만들고 있던 파일은 안 건드림) */
export function meetingNames(startMs: number, mime: string): { audio: string; transcript: string; minutes: string } {
  const t = kst(startMs)
  const base = `${String(t.y).slice(2)}${pad(t.m)}${pad(t.d)}_${pad(t.h)}${pad(t.mi)}`
  return { audio: `${base}_회의녹음.${extOfMime(mime)}`, transcript: `${base}_받아쓰기.txt`, minutes: `${base}_회의록.txt` }
}

/** 받아쓴 조각을 한 글로 — 조각마다 한 줄 · 빈 조각 · 앞뒤 빈칸 정리 */
export const joinTranscript = (parts: readonly string[]) => parts.map(p => p.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n')

const BULLET = /^\s*(?:[·•\-*]|\d+[.)])\s+/
/** 줄마다 '· ' (이미 글머리가 있으면 그대로 · 빈 줄 뺌) */
const bullets = (t: string) => t.split('\n').map(l => l.trim()).filter(Boolean).map(l => (BULLET.test(l) ? l : `· ${l}`)).join('\n')

/** 회의록 글 (보고 · 결재 '회의록' 본문 · 드라이브 .txt) — '할 일 (담당 · 기한):' 묶음은 결재 화면이 할 일로 읽음 · 받아쓴 글은 '──── 받아쓰기 원문' 선 아래(할 일로 안 읽힘 · lib/meetingTodos.ts) */
export function minutesText(f: MeetingFields, o: { startMs: number; sec: number; audioUrl?: string | null }): string {
  const head = [`회의록 · ${f.title.trim() || '회의'}`, `일시: ${meetingWhen(o.startMs)} (${durationLabel(o.sec)})`]
  if (f.where.trim()) head.push(`장소: ${f.where.trim()}`)
  if (f.who.trim()) head.push(`참석: ${f.who.trim()}`)
  if (o.audioUrl) head.push(`녹음: ${o.audioUrl}`)
  const sec = (label: string, body: string) => (body.trim() ? `\n${label}\n${bullets(body)}` : '')
  return [head.join('\n'), sec('안건 · 논의:', f.agenda), sec('결정 사항:', f.decisions), sec('할 일 (담당 · 기한):', f.todos), f.transcript.trim() ? `\n──────── 받아쓰기 원문\n${f.transcript.trim()}` : ''].join('\n').trim()
}

/** 한 장에 넣을 받아쓴 글 길이 (16:9 · 본문 글 크기 기준 어림) */
const PER_SLIDE = 520
/** 긴 글을 줄 경계에서 나눔 (한 줄이 넘치면 그 줄만 잘라 다음 장으로) */
export function chunkText(text: string, max = PER_SLIDE): string[] {
  const out: string[] = []
  let cur = ''
  for (const raw of text.split('\n')) {
    let line = raw.trim()
    if (!line) continue
    while (line.length > max) { if (cur) { out.push(cur); cur = '' } out.push(line.slice(0, max)); line = line.slice(max) }
    if (cur && cur.length + line.length + 1 > max) { out.push(cur); cur = '' }
    cur = cur ? `${cur}\n${line}` : line
  }
  if (cur) out.push(cur)
  return out
}

/** 보드에 넣을 슬라이드: 회의록 한 장(안건이 비면 받아쓴 글 앞부분) + 받아쓴 글이 길면 '받아쓴 글' 장들 */
export function minutesSlides(f: MeetingFields, startMs: number): SlideSpec[] {
  const parts = chunkText(f.transcript)
  const agendaFromTalk = !f.agenda.trim() && parts.length > 0
  const agenda = f.agenda.trim() || (parts[0] ?? '').split('\n').slice(0, 6).join('\n')
  const first: SlideSpec = { layout: 'meeting', fields: { title: f.title.trim(), when: meetingWhen(startMs), where: f.where.trim(), who: f.who.trim(), agenda, decisions: f.decisions.trim(), todos: f.todos.trim() } }
  // 받아쓴 글이 안건 칸에 다 들어갔으면 더 안 넣음 · 아니면 받아쓴 글 전부를 따로 (안건 칸은 앞부분 미리보기)
  const allInAgenda = agendaFromTalk && parts.length === 1 && parts[0].split('\n').length <= 6
  const rest = allInAgenda ? [] : parts
  return [first, ...rest.map((body, i) => ({ layout: 'titleBody' as const, fields: { title: `받아쓴 글${rest.length > 1 ? ` (${i + 1}/${rest.length})` : ''}`, body } }))]
}
