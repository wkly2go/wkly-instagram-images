import { summaryLines } from '../lib/summaryLines'
import { Linkify } from './ui'
import './SummaryLines.css'

/** 보고서 요약: 한 줄에 한 가지. 길면 앞의 몇 줄만 보이고 나머지는 펼침 (2026-12-26 대표 지시) */
export function SummaryLines({ text, max = 6, fold = true }: { text: string; max?: number; fold?: boolean }) {
  const all = summaryLines(text)
  // 두 줄 이하로 넘칠 때는 접지 않음
  const cut = all.length > max + 1 ? max : all.length
  const row = (l: (typeof all)[number], i: number) =>
    l.head ? <span key={i} className="sl-head">{l.text}</span> : <span key={i} className={l.label ? 'sl-row' : 'sl-row no-label'}>{l.label && <b>{l.label}</b>}<span>{fold ? <Linkify text={l.text} /> : l.text}</span></span>
  return (
    <div className="sl">
      {all.slice(0, cut).map(row)}
      {cut < all.length && fold && <details className="sl-more"><summary>나머지 {all.length - cut}줄 보기</summary><div className="sl">{all.slice(cut).map(row)}</div></details>}
    </div>
  )
}
