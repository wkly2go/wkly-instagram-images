// 도면 핀 (2026-12-22): 도면 그림 위에 번호 핀으로 하자 · 질의 · 지시를 남기고, 해결은 [해결]을 눌러야만.
//   - 자리는 그림의 0..1 비율(lib/drawingPins.ts) — 화면 폭이 달라져도 같은 자리
//   - 저장 · 해결 · 지우기는 모두 단추를 누를 때만(알림 · 예약 · 자동 요약 없음)
//   - 사진: 현장 실측 사진 한 줄을 핀에 이음 → 10분 자동 저장으로 드라이브에 들어감 (2026-12-27 · 부르는 쪽 Site.tsx 가 올리고 보여 줌)
//   - 열 때만 불러옴(pages/Site.tsx 에서 lazy)
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Camera, ImagePlus, Trash2, X } from 'lucide-react'
import { Button } from './ui'
import { useAction, useApp, useAsync } from '../lib/app'
import { shortDate, toDateKey } from '../lib/date'
import { PIN_KINDS, PIN_NOTE_MAX, cleanNote, clickToRatio, countOpen, keepPicked, numberPins, ratioToPercent, visiblePins, type PinKind } from '../lib/drawingPins'
import type { DrawingPin } from '../lib/types'
import './DrawingPins.css'

export default function DrawingPins({ projectId, fileKey, src, name, page = 1, onImageError, photoCount, renderPhotos, onAddPhotos }: { projectId: string; fileKey: string; src: string | null; name: string; page?: number; onImageError?: () => void; photoCount: (pinId: string) => number; renderPhotos: (pinId: string) => ReactNode; onAddPhotos: (pin: DrawingPin, files: File[]) => Promise<void> }) {
  const { api, me, version, profileName, toast } = useApp()
  const { busy, run } = useAction()
  const { data: pins, loading, error } = useAsync(() => api.listDrawingPins(projectId, fileKey), [projectId, fileKey, version], [] as DrawingPin[])
  const [openOnly, setOpenOnly] = useState(false)
  const [adding, setAdding] = useState(false)
  const [draft, setDraft] = useState<{ x: number; y: number } | null>(null)
  const [kind, setKind] = useState<PinKind>('하자')
  const [note, setNote] = useState('')
  const [files, setFiles] = useState<File[]>([])
  const [picked, setPicked] = useState<string | null>(null)
  const img = useRef<HTMLImageElement>(null)
  const stage = useRef<HTMLDivElement>(null)

  const no = numberPins(pins)
  const shown = visiblePins(pins, { page, openOnly })
  const open = countOpen(pins)
  const clean = cleanNote(note)
  // '열림만'에서 해결했거나 지운 핀은 고르기를 푼다(불러오는 동안의 빈 목록에서는 그대로)
  const pickedShown = keepPicked(picked, shown) != null
  // 방금 놓은 핀은 목록에 아직 없으니, 한 번이라도 보였던 핀만 푼다
  const seen = useRef<string | null>(null)
  useEffect(() => {
    if (pickedShown) seen.current = picked
    else if (!loading && picked != null && seen.current === picked) setPicked(null)
  }, [loading, picked, pickedShown])

  const stop = () => {
    setAdding(false)
    setDraft(null)
    setNote('')
    setFiles([])
  }
  const tap = (e: React.MouseEvent) => {
    if (!adding || !img.current) return
    const at = clickToRatio(e.clientX, e.clientY, img.current.getBoundingClientRect())
    if (at) setDraft(at)
  }
  const save = () =>
    draft &&
    clean &&
    run(async () => {
      const made = await api.addDrawingPin({ project_id: projectId, file_key: fileKey, page, x: draft.x, y: draft.y, kind, note: clean })
      // 핀은 이미 저장됨 — 사진만 못 올렸으면 그렇게 알림(같은 핀을 또 놓지 않게)
      const shots = files
      stop()
      const bad = shots.length ? await onAddPhotos(made, shots).then(() => false, () => true) : false
      setPicked(made.id)
      toast(bad ? '핀은 저장했지만 사진을 모두 올리지 못했습니다. 목록에서 그 핀을 눌러 다시 넣어 주세요.' : shots.length ? `핀과 사진 ${shots.length}장을 저장했습니다.` : '핀을 놓았습니다.')
    })
  const pick = (id: string, scroll: boolean) => {
    setPicked(picked === id ? null : id)
    if (scroll) stage.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }

  return (
    <div className="dpin">
      <div className="dpin-head">
        <b className="t-bodyb">도면 핀</b>
        <span className="t-cap dpin-count">열림 {open} · 전체 {pins.length}</span>
        <label className="dpin-check">
          <input type="checkbox" checked={openOnly} onChange={e => setOpenOnly(e.target.checked)} /> 열림만
        </label>
        <Button size="sm" kind={adding ? 'outline' : 'blue'} disabled={!src || busy} onClick={() => (adding ? stop() : setAdding(true))}>
          {adding ? '놓기 취소' : '핀 놓기'}
        </Button>
      </div>
      {adding && <div className="dpin-hint">{draft ? '종류와 내용을 적고 [핀 저장]을 누르세요. 도면을 다시 누르면 자리가 바뀝니다.' : '도면에서 핀을 놓을 자리를 누르세요.'}</div>}
      <div className="dpin-body">
        <div className={`dpin-stage ${adding ? 'adding' : ''}`} ref={stage} onClick={tap}>
          {src ? <img ref={img} src={src} alt={name} draggable={false} onError={onImageError} /> : <div className="dpin-wait t-cap">도면을 불러오는 중…</div>}
          {src &&
            shown.map(p => (
              <button
                key={p.id}
                type="button"
                className={`dpin-pin ${p.status === '해결' ? 'done' : ''} ${picked === p.id ? 'on' : ''}`}
                style={ratioToPercent(p.x, p.y)}
                onClick={e => {
                  // 핀을 놓는 중에는 기존 핀 위를 눌러도 그 자리에 새 핀(막지 않고 판의 tap 으로 넘김)
                  if (adding) return
                  e.stopPropagation()
                  pick(p.id, false)
                }}
                aria-label={`${no.get(p.id)}번 ${p.kind} ${p.status}`}
                aria-pressed={picked === p.id}
              >
                {no.get(p.id)}
              </button>
            ))}
          {src && draft && <span className="dpin-pin draft" style={ratioToPercent(draft.x, draft.y)} aria-hidden />}
        </div>
        <div className="dpin-side">
          {adding && draft && (
            <div className="dpin-form">
              <div className="dpin-kinds" role="group" aria-label="종류">
                {PIN_KINDS.map(k => (
                  <button key={k} type="button" className={`chip ${kind === k ? 'active' : ''}`} aria-pressed={kind === k} onClick={() => setKind(k)}>
                    {k}
                  </button>
                ))}
              </div>
              <textarea className="input dpin-note" rows={2} maxLength={PIN_NOTE_MAX} value={note} onChange={e => setNote(e.target.value)} placeholder="내용 (예: 타일 줄눈 벌어짐)" aria-label="내용" />
              <PhotoButtons disabled={busy} onPick={f => setFiles([...files, ...f])} />
              {files.length > 0 && (
                <div className="dpin-files">
                  <span>사진 {files.length}장을 함께 저장합니다.</span>
                  <button type="button" className="icon-btn sm" aria-label="고른 사진 빼기" title="고른 사진 빼기" onClick={() => setFiles([])}>
                    <X size={14} />
                  </button>
                </div>
              )}
              <div className="dpin-actions">
                <Button size="sm" disabled={!clean || busy} onClick={() => void save()}>
                  핀 저장
                </Button>
                <Button size="sm" kind="outline" disabled={busy} onClick={stop}>
                  취소
                </Button>
              </div>
            </div>
          )}
          {error ? (
            <p className="t-cap">핀을 불러오지 못했습니다. {error}</p>
          ) : shown.length === 0 ? (
            <p className="t-cap dpin-empty">{loading ? '불러오는 중…' : pins.length === 0 ? '아직 핀이 없습니다. [핀 놓기]를 누르고 도면을 누르세요.' : '열린 핀이 없습니다.'}</p>
          ) : (
            <ol className="dpin-list" aria-label="핀 목록">
              {shown.map(p => (
                <li key={p.id} className={`dpin-row ${picked === p.id ? 'on' : ''} ${p.status === '해결' ? 'done' : ''}`}>
                  <button type="button" className="dpin-row-main" onClick={() => pick(p.id, true)} aria-pressed={picked === p.id}>
                    <span className="dpin-no">{no.get(p.id)}</span>
                    <span className="dpin-text">
                      <span className="dpin-line">
                        <b>{p.kind}</b>
                        <span className={p.status === '열림' ? 'dpin-open' : 'dpin-closed'}>{p.status}</span>
                      </span>
                      <span className="dpin-memo">{p.note}</span>
                      <span className="t-cap dpin-meta">
                        <span>{profileName(p.created_by)} · {shortDate(toDateKey(p.created_at))}</span>
                        {photoCount(p.id) > 0 && <span>사진 {photoCount(p.id)}</span>}
                        {p.status === '해결' && p.resolved_at && <span>해결 {profileName(p.resolved_by)} · {shortDate(toDateKey(p.resolved_at))}</span>}
                      </span>
                    </span>
                  </button>
                  <span className="dpin-row-act">
                    {p.status === '열림' ? (
                      <Button size="sm" kind="outline" disabled={busy} onClick={() => void run(() => api.setDrawingPinStatus(p.id, '해결'), `${no.get(p.id)}번 핀을 해결로 바꿨습니다.`)}>
                        해결
                      </Button>
                    ) : (
                      <button type="button" className="quick-btn" disabled={busy} onClick={() => void run(() => api.setDrawingPinStatus(p.id, '열림'), `${no.get(p.id)}번 핀을 다시 열었습니다.`)}>
                        다시 열기
                      </button>
                    )}
                    {(p.created_by === me.id || me.role === 'admin') && (
                      <button
                        type="button"
                        className="icon-btn sm"
                        disabled={busy}
                        aria-label={`${no.get(p.id)}번 핀 지우기`}
                        title="핀 지우기"
                        onClick={() => window.confirm(`${no.get(p.id)}번 핀을 지울까요?`) && void run(() => api.deleteDrawingPin(p.id), '핀을 지웠습니다.')}
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </span>
                  {picked === p.id && (
                    <div className="dpin-photos">
                      {renderPhotos(p.id)}
                      <PhotoButtons disabled={busy} onPick={f => void run(() => onAddPhotos(p, f), `${no.get(p.id)}번 핀에 사진 ${f.length}장을 넣었습니다.`)} />
                    </div>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </div>
    </div>
  )
}

/** 사진 찍기(휴대폰 카메라) · 앨범에서 여러 장 */
function PhotoButtons({ disabled, onPick }: { disabled: boolean; onPick: (files: File[]) => void }) {
  const take = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = Array.from(e.target.files ?? [])
    e.target.value = ''
    if (f.length) onPick(f)
  }
  return (
    <div className="dpin-actions">
      <label className={`btn btn-outline btn-sm ${disabled ? 'disabled' : ''}`}>
        <Camera size={14} /> 사진 찍기
        <input type="file" accept="image/*" capture="environment" hidden disabled={disabled} onChange={take} />
      </label>
      <label className={`btn btn-outline btn-sm ${disabled ? 'disabled' : ''}`}>
        <ImagePlus size={14} /> 앨범에서
        <input type="file" accept="image/*" multiple hidden disabled={disabled} onChange={take} />
      </label>
    </div>
  )
}
