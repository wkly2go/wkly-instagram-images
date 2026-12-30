import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Plus } from 'lucide-react'
import { Button } from '../../ui'
import { addDays, dateLabel, mondayOf, shortDate, timeLabel, toDateKey, todayKey, weekday } from '../../../lib/date'
import {
  filterNewsEvents, firstScheduleDay, saveableSchedule, scheduleInput, scheduleLimits, scheduleStatuses,
  type NewsEvent, type ScheduleFilter,
} from '../../../lib/studio/newsSchedule'
import './schedule.css'

export interface NewsScheduleProps {
  events: readonly NewsEvent[]
  articles: readonly { id: string; title: string }[]
  onSave: (event: NewsEvent) => Promise<void>
  onSelectArticle: (id: string) => void
  onCreateArticle: (event: NewsEvent) => void
  readOnly?: boolean
  selectedId?: string | null
}

function statusOptions() {
  return Object.entries(scheduleStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)
}

function newEvent(day: string): NewsEvent {
  return {
    id: crypto.randomUUID(), title: '', location: '', details: '', assignee: '', status: 'tentative',
    starts_at: day + 'T10:00:00+09:00', ends_at: day + 'T11:00:00+09:00', article_id: null,
  }
}

function Editor({ initial, articles, onSave, onClose }: {
  initial: NewsEvent
  articles: NewsScheduleProps['articles']
  onSave: NewsScheduleProps['onSave']
  onClose: () => void
}) {
  // 외부에서 새로 고침해도 편집을 시작한 시점의 버전을 보존한다.
  const [draft, setDraft] = useState(initial)
  const [start, setStart] = useState(scheduleInput(initial.starts_at))
  const [end, setEnd] = useState(scheduleInput(initial.ends_at))
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (saving) return
    setError('')
    setSaving(true)
    try {
      await onSave(saveableSchedule(draft, start, end))
    } catch (err) {
      setError(err instanceof Error ? err.message : '저장하지 못했습니다. 잠시 후 다시 시도해 주세요.')
    } finally {
      setSaving(false)
    }
  }

  return <form className="nsc-editor" onSubmit={submit}>
    <fieldset disabled={saving}>
      <label className="nsc-wide">일정 제목
        <input autoFocus required maxLength={scheduleLimits.title} value={draft.title}
          onChange={e => setDraft({ ...draft, title: e.target.value })} />
      </label>
      <label>시작 · 한국 시간
        <input required type="datetime-local" value={start} onChange={e => setStart(e.target.value)} />
      </label>
      <label>종료 · 한국 시간
        <input required type="datetime-local" value={end} onChange={e => setEnd(e.target.value)} />
      </label>
      <label>장소
        <input value={draft.location} maxLength={scheduleLimits.location} placeholder="취재 장소"
          onChange={e => setDraft({ ...draft, location: e.target.value })} />
      </label>
      <label>담당
        <input value={draft.assignee} maxLength={scheduleLimits.assignee} placeholder="취재 담당자"
          onChange={e => setDraft({ ...draft, assignee: e.target.value })} />
      </label>
      <label>일정 상태
        <select aria-label="일정 상태" value={draft.status} onChange={e => setDraft({ ...draft, status: e.target.value as NewsEvent['status'] })}>
          {statusOptions()}
        </select>
      </label>
      <label>연결 기사
        <select aria-label="연결 기사" value={draft.article_id ?? ''} onChange={e => setDraft({ ...draft, article_id: e.target.value || null })}>
          <option value="">연결 안 함</option>
          {draft.article_id && !articles.some(a => a.id === draft.article_id) &&
            <option value={draft.article_id} disabled>현재 목록에 없는 기사</option>}
          {articles.map(a => <option value={a.id} key={a.id}>{a.title || '제목 없는 기사'}</option>)}
        </select>
      </label>
      <label className="nsc-wide">취재 계획
        <textarea rows={4} maxLength={scheduleLimits.details} value={draft.details}
          placeholder="확인할 내용과 준비할 자료를 적어 주세요."
          onChange={e => setDraft({ ...draft, details: e.target.value })} />
      </label>
    </fieldset>
    {error && <p role="alert">{error}</p>}
    <div className="nsc-line">
      <Button kind="primary" type="submit" disabled={saving}>{saving ? '저장 중…' : '일정 저장'}</Button>
      <Button kind="outline" onClick={onClose} disabled={saving}>취소</Button>
    </div>
  </form>
}

export default function NewsSchedule({ events, articles, onSave, onSelectArticle, onCreateArticle,
  readOnly = false, selectedId }: NewsScheduleProps) {
  const [anchor, setAnchor] = useState<string | null>(null)
  const [status, setStatus] = useState<ScheduleFilter>('')
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState<NewsEvent | null>(null)
  const [expanded, setExpanded] = useState<string | null>(selectedId ?? null)
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const expandedRow = useRef<HTMLLIElement>(null)
  const selectedAt = events.find(e => e.id === selectedId)?.starts_at
  const day = anchor ?? firstScheduleDay(events)
  const monday = mondayOf(day || todayKey())
  const sunday = addDays(monday, 6)
  const rows = filterNewsEvents(events, day, status, query)
  const linked = new Map(articles.map(article => [article.id, article.title || '제목 없는 기사']))

  function showRow(id: string, startsAt: string) {
    setExpanded(id)
    setAnchor(toDateKey(startsAt))
    setStatus('')
    setQuery('')
  }
  useEffect(() => {
    if (selectedId && selectedAt) showRow(selectedId, selectedAt)
  }, [selectedId, selectedAt])

  useEffect(() => {
    if (expanded && !editing) expandedRow.current?.scrollIntoView({ block: 'nearest' })
  }, [expanded, editing, selectedAt, day])

  async function save(event: NewsEvent) {
    await onSave(event)
    setEditing(null)
    showRow(event.id, event.starts_at)
    setMessage('일정을 저장했습니다.')
  }
  async function create(event: NewsEvent) {
    setError('')
    setCreating(true)
    try {
      await onCreateArticle(event)
    } catch (err) {
      setError(err instanceof Error ? err.message : '기사를 만들지 못했습니다.')
    } finally {
      setCreating(false)
    }
  }

  if (editing && !readOnly) return <section className="nsc" aria-label="취재 일정 편집">
    <h3>{events.some(e => e.id === editing.id) ? '일정 수정' : '일정 추가'}</h3>
    <Editor initial={editing} articles={articles} onSave={save} onClose={() => setEditing(null)} />
  </section>

  return <section className="nsc" aria-label="취재 일정">
    <div className="nsc-line">
      <h3>{day ? `${monday.slice(0, 4)}. ${shortDate(monday)} – ${shortDate(sunday)}` : '전체 기간'}</h3>
      <span className="nsc-meta" aria-live="polite">{rows.length}건 · 한국 시간</span>
      {!readOnly && <Button kind="primary" size="sm" className="nsc-add" disabled={creating}
        onClick={() => setEditing(newEvent(day || todayKey()))}><Plus size={15} />일정 추가</Button>}
    </div>
    <div className="nsc-line nsc-tools">
      <div className="nsc-line">
        <Button kind="outline" size="sm" aria-label="이전 주" onClick={() => setAnchor(addDays(monday, -7))}>
          <ChevronLeft size={16} />
        </Button>
        <Button kind="outline" size="sm" onClick={() => setAnchor(todayKey())}>이번 주</Button>
        <Button kind="outline" size="sm" aria-label="다음 주" onClick={() => setAnchor(addDays(monday, 7))}>
          <ChevronRight size={16} />
        </Button>
        <Button kind={day ? 'outline' : 'primary'} size="sm" aria-pressed={!day}
          onClick={() => setAnchor('')}>전체 기간</Button>
      </div>
      <input type="date" aria-label="주간 일정 날짜" value={day} min="1900-01-01" max="9998-12-31"
        onChange={e => { if (e.target.validity.valid) setAnchor(e.target.value) }} />
      <select aria-label="일정 필터" value={status} onChange={e => setStatus(e.target.value as ScheduleFilter)}>
        <option value="">모든 일정</option>
        {statusOptions()}
        <option value="linked">기사 연결됨</option>
        <option value="unlinked">기사 미연결</option>
      </select>
      <input type="search" value={query} aria-label="취재 일정 검색" placeholder="제목·장소·담당·계획 검색"
        onChange={e => setQuery(e.target.value)} />
    </div>
    <p className="nsc-meta">일정을 확정해도 기사 발행은 예약되지 않습니다. 연결한 기사에서 수첩과 원고를 관리하세요.</p>
    {message && <p role="status">{message}</p>}
    {error && <p role="alert">{error}</p>}
    {!rows.length && <p>조건에 맞는 일정이 없습니다. <Button size="sm" kind="outline" onClick={() => {
      setAnchor(''); setStatus(''); setQuery('')
    }}>전체 일정 보기</Button></p>}
    <ul className="nsc-list">
      {rows.map(row => {
        const start = toDateKey(row.starts_at)
        const end = toDateKey(row.ends_at)
        const isOpen = expanded === row.id
        const articleId = row.article_id
        const article = articleId && linked.get(articleId)
        return <li key={row.id} ref={isOpen ? expandedRow : undefined} className={isOpen ? 'nsc-open' : ''}>
          <button type="button" className="nsc-row" aria-expanded={isOpen}
            onClick={() => { setExpanded(isOpen ? null : row.id); setMessage(''); setError('') }}>
            <span className="nsc-when">
              <time dateTime={row.starts_at}>{day ? `${shortDate(start)} (${weekday(start)})` : dateLabel(start)}</time>
              <span className="nsc-meta">{timeLabel(row.starts_at)} – {start !== end && shortDate(end) + ' '}{timeLabel(row.ends_at)}</span>
            </span>
            <span className="nsc-what">
              <strong>{row.title}</strong>
              <span className="nsc-meta">{row.location || '장소 미정'} · {row.assignee || '담당 미정'}</span>
            </span>
            <span className="nsc-state">
              <span>{scheduleStatuses[row.status]}</span>
              {row.article_id && <span className="nsc-meta">기사 연결됨</span>}
            </span>
            <ChevronDown size={16} aria-hidden="true" />
          </button>
          {isOpen && <div className="nsc-detail">
            {row.details && <p>{row.details}</p>}
            {row.article_id && <p>연결 기사 · {article || '현재 목록에 없는 기사'}</p>}
            <div className="nsc-line">
              {!readOnly && <Button kind="outline" size="sm" disabled={creating} onClick={() => setEditing(row)}>
                수정·기사 연결
              </Button>}
              {articleId
                ? <Button kind="primary" size="sm" disabled={creating}
                  onClick={() => onSelectArticle(articleId)}>기사·수첩 열기</Button>
                : !readOnly && row.status !== 'cancelled' && <Button kind="primary" size="sm" disabled={creating}
                  onClick={() => create(row)}>새 기사 만들기</Button>}
            </div>
          </div>}
        </li>
      })}
    </ul>
  </section>
}
