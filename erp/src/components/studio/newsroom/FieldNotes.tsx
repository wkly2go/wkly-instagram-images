import { useEffect, useRef, useState } from 'react'
import { ArrowDownToLine, ArrowUpFromLine, Plus, Printer } from 'lucide-react'
import { todayKst } from '../../../lib/interviews'
import {
  dayLabel, estimates, importVisits, methods, results, siteCodes, sites, summarizeVisits,
  validateVisits, visitLimit, visitsCsv, visitsJson, type Visit,
} from '../../../lib/studio/newsField'
import './field.css'

type Props = { value: Visit[]; onChange: (next: Visit[]) => void; readOnly: boolean }
type Summary = ReturnType<typeof summarizeVisits>
type RecordRow = Summary['rows'][number]
type Pending = { base: string } & (
  | { kind: 'edit'; index: number }
  | { kind: 'delete'; index: number }
  | { kind: 'merge'; next: Visit[] }
)

const signed = (n: number | null) => n === null ? '—' : (n > 0 ? '+' : '') + n + '분'
const minute = (n: string) => n === '' ? null : Number(n)
const options = (map: Record<string, string>) => Object.entries(map).map(([key, label]) => <option key={key} value={key}>{label}</option>)
const time = (r?: RecordRow) => !r ? '—' : (r.wait === null ? results[r.result] : r.wait + '분') + (r.ok ? '' : ' 제외')
const forecast = (r: RecordRow) => r.low === null ? estimates[r.estimate] : r.low + (r.high === null ? '' : '~' + r.high) + '분'
const deviation = (r: RecordRow) => r.inside === null ? signed(r.delta) : r.inside ? '범위 안' : '범위 밖'
const byArea = (stat: Summary['areas'][number]['weekday']) => stat.median === null ? '—' : stat.median + '분 (' + stat.count + '건)'

function fresh(value: Visit[]): Visit {
  const site = siteCodes.find(code => value.filter(v => v.site === code).length < 2) ?? 'S1'
  const other = value.find(v => v.site === site)
  return {
    site, date: todayKst(), holiday: false, venue: other?.venue ?? '', eventId: other?.eventId ?? '',
    evidence: '', notes: '', method: 'line', result: 'entered', estimate: 'none', low: null, high: null, start: '', end: '',
  }
}

function download(value: Visit[], format: 'json' | 'csv') {
  const csv = format === 'csv'
  const file = new Blob([csv ? visitsCsv(value) : visitsJson(value)], { type: csv ? 'text/csv;charset=utf-8' : 'application/json;charset=utf-8' })
  const link = document.createElement('a')
  link.href = URL.createObjectURL(file)
  link.download = 'WKLY-Field-01-' + todayKst() + '.' + format
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(link.href), 10000)
}

// 기사 원고·다른 업무 정보·입력 중인 값은 인쇄하지 않는다.
function printNotes(source: HTMLElement) {
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;width:0;height:0;border:0'
  document.body.append(frame)
  const doc = frame.contentDocument
  const win = frame.contentWindow
  if (!doc || !win) { frame.remove(); throw new Error('수첩 인쇄 화면을 열 수 없습니다.') }
  const sheet = source.cloneNode(true) as HTMLElement
  sheet.querySelectorAll('button').forEach(node => node.remove())
  sheet.querySelectorAll('details').forEach(node => { node.open = true })
  doc.title = '더위클리 현장 취재 수첩'
  const title = doc.createElement('h2')
  title.textContent = '더위클리  /  현장 취재 수첩 01  ·  편집부 내부용'
  const style = doc.createElement('style')
  style.textContent = `
    .wk-field {font:10pt/1.5 sans-serif;word-break:keep-all;overflow-wrap:break-word}
    .wk-field table {width:100%;border-collapse:collapse;table-layout:fixed}
    .wk-field th,.wk-field td {text-align:left;border-bottom:1px solid;padding:4px}
    .wk-field .nf-stats,.wk-field .nf-columns {display:grid;grid-template-columns:repeat(2,1fr);gap:6px}
    .wk-field .nf-stat strong,.wk-field .nf-record span {display:block}
    .wk-field .nf-record,.wk-field table {break-inside:avoid}
    .wk-field .nf-record {border-top:1px solid;padding:8px 0}
    .wk-field .nf-note {white-space:pre-wrap}
    .wk-field summary {font-weight:bold;margin:12px 0 6px}`
  doc.head.append(style)
  doc.body.className = 'wk-field'
  doc.body.append(title, sheet)
  const timer = window.setTimeout(() => frame.remove(), 120000)
  const cleanup = () => { window.clearTimeout(timer); frame.remove() }
  win.addEventListener('afterprint', cleanup, { once: true })
  try { win.print() } catch { cleanup(); throw new Error('인쇄 창을 열 수 없습니다.') }
}

function VisitEditor({ value, index, cancel, apply }: {
  value: Visit[]; index: number; cancel: () => void; apply: (next: Visit[]) => void
}) {
  const [v, set] = useState(() => value[index] ?? fresh(value))
  const [error, setError] = useState('')
  const form = useRef<HTMLDivElement>(null)
  useEffect(() => { form.current?.scrollIntoView({ block: 'nearest' }) }, [])
  const other = value.find((r, i) => i !== index && r.site === v.site)
  const patch = (change: Partial<Visit>) => { set({ ...v, ...change }); setError('') }
  function chooseSite(site: Visit['site']) {
    const match = value.find((r, i) => i !== index && r.site === site)
    const auto = index < 0 && v.venue === (other?.venue ?? '') && v.eventId === (other?.eventId ?? '')
    patch(auto ? { site, venue: match?.venue ?? '', eventId: match?.eventId ?? '' } : { site })
  }
  const next = [...value]
  next[index < 0 ? next.length : index] = v
  let preview = ''
  try {
    const r = summarizeVisits(next).rows[index < 0 ? next.length - 1 : index]
    preview = [r.wait === null ? results[r.result] : '실제 대기 ' + r.wait + '분',
      r.delta !== null || r.inside !== null ? '안내 대비 ' + deviation(r) : '',
      r.ok ? '집계 대상' : '집계 제외 · ' + r.flags.join(', ')].filter(Boolean).join(' · ')
  } catch { /* 입력하는 동안은 아래 안내만 표시한다. */ }
  function submit() {
    try { apply(validateVisits(next)) } catch (e) { setError((e as Error).message) }
  }
  return <div className="nf-editor" role="group" aria-label="방문 내용 입력" ref={form}
    onKeyDown={e => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) e.preventDefault() }}>
    <div className="nf-bar"><strong>{index < 0 ? '방문 기록 추가' : '방문 기록 수정'}</strong><span>한국 시간 기준</span></div>
    <div className="nf-fields">
      <label>지점<select value={v.site} onChange={e => chooseSite(e.target.value as Visit['site'])}>
        {siteCodes.map(code => <option key={code} value={code}>{sites[code]} {code}</option>)}
      </select></label>
      <label>방문일 {dayLabel(v.date) && '· ' + dayLabel(v.date)}<input type="date" value={v.date} min="2000-01-01" max="2099-12-31" onChange={e => patch({ date: e.target.value })} /></label>
      <label className="nf-check"><input type="checkbox" checked={v.holiday} onChange={e => patch({ holiday: e.target.checked })} />공휴일</label>
      <label>장소명<input value={v.venue} maxLength={65} placeholder="지점까지 구분" onChange={e => patch({ venue: e.target.value })} /></label>
      <label>행사 ID<input value={v.eventId} maxLength={65} placeholder="두 방문에 같은 ID" onChange={e => patch({ eventId: e.target.value })} /></label>
      <label>근거 코드<input value={v.evidence} maxLength={60} placeholder="취재 원본 식별자" onChange={e => patch({ evidence: e.target.value })} /></label>
      {other && <div className="nf-wide nf-muted">같은 지점의 기록 · {other.date} ({dayLabel(other.date)}) · {other.venue} / {other.eventId}</div>}
      <label>입장 방식<select value={v.method} onChange={e => patch({ method: e.target.value as Visit['method'] })}>{options(methods)}</select></label>
      <label>결과<select value={v.result} onChange={e => patch({ result: e.target.value as Visit['result'] })}>{options(results)}</select></label>
      <label>안내 유형<select value={v.estimate} onChange={e => patch({ estimate: e.target.value as Visit['estimate'] })}>{options(estimates)}</select></label>
      <label>시작 시각<input type="time" value={v.start} onChange={e => patch({ start: e.target.value })} /></label>
      {v.result === 'entered' && <label>입장 시각<input type="time" value={v.end} onChange={e => patch({ end: e.target.value })} /></label>}
      {(v.estimate === 'point' || v.estimate === 'range') && <label>{v.estimate === 'point' ? '안내' : '최소'} 시간 (분)<input type="number" min={0} max={1440} inputMode="numeric" value={v.low ?? ''} onChange={e => patch({ low: minute(e.target.value) })} /></label>}
      {v.estimate === 'range' && <label>최대 시간 (분)<input type="number" min={0} max={1440} inputMode="numeric" value={v.high ?? ''} onChange={e => patch({ high: minute(e.target.value) })} /></label>}
      <label className="nf-wide">현장 메모 (선택)<textarea rows={2} maxLength={600} value={v.notes} placeholder="안내 문구와 위치, 지연 사유 등. 이름과 전화번호는 제외하세요." onChange={e => patch({ notes: e.target.value })} /></label>
    </div>
    {error ? <div className="nf-warn" role="alert">{error}</div> : <div className="nf-muted" role="status">{preview || '12:45~13:15에 현장에서 줄을 서고 당일 입장한 경우만 집계합니다.'}</div>}
    <div className="nf-actions">
      <button type="button" className="btn btn-primary btn-sm" onClick={submit}>{index < 0 ? '기록 반영' : '수정 반영'}</button>
      <button type="button" className="btn btn-outline btn-sm" onClick={cancel}>취소</button>
    </div>
  </div>
}

function Comparisons({ data }: { data: Summary }) {
  return <>
    <div className="nf-stats">
      <div className="nf-stat">집계 대상<strong>{data.valid} / {data.total}건</strong>제외 {data.excluded}건</div>
      <div className="nf-stat">평일·토요일 비교<strong>{data.paired} / 6곳</strong>같은 장소·행사</div>
      <div className="nf-stat">오차 중앙값<strong>{signed(data.medianError)}</strong>실제 − 단일 안내 {data.pointCount}건</div>
      <div className="nf-stat">안내 범위 안<strong>{data.rangeCount ? data.rangeInside + ' / ' + data.rangeCount + '건' : '—'}</strong>안내 없음 {data.noEstimate}건</div>
    </div>
    <details>
      <summary>지점별 대기 시간과 지역별 중앙값</summary>
      <div className="nf-columns">
        <div>
          <table aria-label="지점별 대기 시간">
            <thead><tr><th>지점</th><th>평일</th><th>토요일</th><th>차이</th></tr></thead>
            <tbody>{data.pairs.map(p => <tr key={p.site}><th scope="row">{sites[p.site]} {p.site}</th><td>{time(p.weekday)}</td><td>{time(p.sat)}</td><td>{signed(p.diff)}</td></tr>)}</tbody>
          </table>
          <p>차이는 토요일에서 평일 대기 시간을 뺀 값입니다.</p>
        </div>
        <div>
          <table aria-label="지역별 대기 시간 중앙값">
            <thead><tr><th>지역</th><th>평일</th><th>토요일</th></tr></thead>
            <tbody>{data.areas.map(a => <tr key={a.area}><th scope="row">{a.area}</th><td>{byArea(a.weekday)}</td><td>{byArea(a.sat)}</td></tr>)}</tbody>
          </table>
          <p>호출 기준·안내 기준 불명 {data.otherEstimate}건은 안내 오차에서 제외합니다. 범위에는 양 끝값이 포함됩니다.</p>
        </div>
      </div>
      <p>지점당 평일 하루와 토요일 하루를 기록합니다. 공휴일과 일요일, 행사·장소 불일치, 다른 지점과 중복된 방문은 제외합니다. 제한된 현장 관찰이므로 지역 순위나 공식 평균으로 인용하지 마세요.</p>
    </details>
  </>
}

export default function FieldNotes(props: Props) {
  let data: Summary
  try { data = summarizeVisits(props.value) }
  catch (error) {
    return <div className="wk-field"><div role="alert" className="nf-warn">수첩을 열지 못했습니다. {(error as Error).message} 원자료를 유지하고 다시 불러오세요.</div></div>
  }
  return <Notebook key={props.readOnly ? 'locked' : 'edit'} {...props} data={data} />
}

function Notebook({ value, onChange, readOnly, data }: Props & { data: Summary }) {
  const input = useRef<HTMLInputElement>(null)
  const sheet = useRef<HTMLDivElement>(null)
  const [pending, setPending] = useState<Pending | null>(null)
  const [reading, setReading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const base = JSON.stringify(value)
  const busy = !!pending || reading
  const stale = pending && base !== pending.base
  function begin(action: Pending | null) {
    setError('')
    setMessage('')
    setPending(action)
  }
  function apply(next: Visit[]) {
    if (readOnly || stale) return
    onChange(next)
    begin(null)
    setMessage('수첩에 반영했습니다. 상단의 ‘취재 저장’을 눌러 마무리하세요.')
  }
  async function load(file: File) {
    if (readOnly || busy) return
    begin(null)
    setReading(true)
    try {
      if (file.size >= 1024 * 1024) throw new Error('1MB 미만의 수첩 파일을 선택하세요.')
      const next = importVisits(value, await file.text())
      if (next.length === data.total) setMessage('동일한 기록이 이미 있거나 파일이 비어 있습니다.')
      else setPending({ kind: 'merge', base, next })
    } catch (e) { setError('가져오지 못했습니다. ' + (e as Error).message + ' 기존 기록은 유지됩니다.') }
    finally { setReading(false) }
  }
  function output(format: 'json' | 'csv' | 'print') {
    setError('')
    try {
      if (format === 'print') { if (sheet.current) printNotes(sheet.current) }
      else download(value, format)
    } catch { setError('수첩을 내보내지 못했습니다. 브라우저 설정을 확인하세요.') }
  }
  const removed = pending?.kind === 'delete' ? value[pending.index] : null
  return <div className="wk-field" role="region" aria-label="현장 취재 수첩">
    <div className="nf-bar">
      <strong>팝업 대기 시간 · {data.total} / {visitLimit}건</strong>
      <div className="nf-actions">
        {!readOnly && <>
          <input type="file" hidden ref={input} aria-label="수첩 JSON 파일" accept=".json,application/json"
            onChange={e => { const file = e.target.files?.[0]; e.target.value = ''; if (file) void load(file) }} />
          <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => input.current?.click()}><ArrowUpFromLine size={15} />{reading ? '읽는 중' : 'JSON 가져오기'}</button>
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || data.total >= visitLimit} onClick={() => begin({ kind: 'edit', base, index: -1 })}><Plus size={15} />기록 추가</button>
        </>}
      </div>
    </div>
    {!readOnly && pending && (stale ? <div className="nf-editor">
      <div className="nf-warn" role="alert">작업 중 수첩이 변경되었습니다. 최신 기록을 확인한 뒤 다시 시도하세요.</div>
      <button type="button" className="btn btn-outline btn-sm" onClick={() => begin(null)}>닫기</button>
    </div> : pending.kind === 'edit' ? <VisitEditor value={value} index={pending.index} cancel={() => begin(null)} apply={apply} />
      : <div className="nf-editor" role="group" aria-label="수첩 변경 확인">
        <div>{pending.kind === 'merge' ? '기존 ' + data.total + '건에 새 방문 ' + (pending.next.length - data.total) + '건을 합칠까요?'
          : removed?.site + ' · ' + removed?.date + ' · ' + removed?.venue + ' 방문 기록을 삭제할까요?'}</div>
        <div className="nf-actions">
          <button type="button" className="btn btn-primary btn-sm" onClick={() => apply(pending.kind === 'merge' ? pending.next : value.filter((_, i) => i !== pending.index))}>{pending.kind === 'merge' ? '합치기' : '삭제 확인'}</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => begin(null)}>취소</button>
        </div>
      </div>)}
    {error && <div role="alert" className="nf-warn">{error}</div>}
    {message && <div role="status" className="nf-muted">{message}</div>}
    {data.total === 0 ? <div className="nf-empty">성수·여의도·홍대 각 2곳에서 같은 팝업을 평일과 토요일에 한 번씩 방문합니다. 관찰 시작은 한국 시간 12:45~13:15입니다.</div> : <>
      <div ref={sheet} className="nf-sheet">
        <Comparisons data={data} />
        <div className="nf-bar"><strong>방문 원자료</strong><span>한국 시간 · 편집부 내부용</span></div>
        {data.rows.map(r => <div className="nf-record" key={r.site + r.date}>
          <div className="nf-bar">
            <strong>{sites[r.site]} {r.site} · <time dateTime={r.date}>{r.date} ({dayLabel(r.date)})</time></strong>
            {!readOnly && <div className="nf-actions">
              <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => begin({ kind: 'edit', base, index: r.index })}>수정</button>
              <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => begin({ kind: 'delete', base, index: r.index })}>삭제</button>
            </div>}
          </div>
          <span>{r.venue} / {r.eventId} · 근거 {r.evidence}</span>
          <div className="nf-columns">
            <span>{methods[r.method]} · {r.start}{r.end && ' → ' + r.end} · {r.wait === null ? results[r.result] : '대기 ' + r.wait + '분'}</span>
            <span>안내 {forecast(r)} · 대조 {deviation(r)}</span>
          </div>
          {r.notes && <span className="nf-note">{r.notes}</span>}
          <span className={r.ok ? 'nf-muted' : 'nf-warn'}>{r.ok ? '집계 대상' : '집계 제외 · ' + r.flags.join(', ')}</span>
        </div>)}
      </div>
      <div className="nf-bar">
        <span>근거 코드와 메모 포함</span>
        <div className="nf-actions">
          <button type="button" className="btn btn-outline btn-sm" onClick={() => output('json')}><ArrowDownToLine size={15} />JSON</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => output('csv')}><ArrowDownToLine size={15} />CSV</button>
          <button type="button" className="btn btn-outline btn-sm" onClick={() => output('print')}><Printer size={15} />인쇄</button>
        </div>
      </div>
    </>}
  </div>
}
