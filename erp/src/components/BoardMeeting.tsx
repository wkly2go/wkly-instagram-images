// 화이트보드 › 회의 녹음 창 (2026-12-21 대표 '회의록 작성을 위한 저장 기능과 녹음 기능을 만들어' · 규칙 lib/boardMeeting.ts)
//  - 녹음(마이크) + 받아쓰기(브라우저 음성 인식 · 무료 · 크롬 · 사파리 — 안 되는 곳은 녹음만)
//  - 끝내면 저절로: 프로젝트 드라이브 01.협의자료/03.회의록/<YYMMDD>_회의 에 녹음 · 받아쓴 글 (새 파일만 · 드라이브 연동 규칙)
//  - 누르면: 보드에 회의록 슬라이드 · 보고 · 결재 '회의록'으로 저장(거기서 할 일로 만들 수 있음)
//  - 창을 닫아도 녹음은 이어짐(머리 줄 마이크 단추에 빨간 점) — 보드를 떠나면 녹음이 끝나니 그 전에 '끝내기'
import { useEffect, useRef, useState } from 'react'
import { FolderOpen, Mic, Pause, Play, Presentation, Save, Square, X } from 'lucide-react'
import { interruptedMessage, isAppleTouch, meetingAudioMode, micPermissionHelp, micUnavailable, openMeetingMic, prepareMicCheck, startMeetingCapture, watchMicInput, type InputState, type MeetingCapture } from '../lib/meetingCapture'
import type { SlideSpec } from '../lib/slideMaker'
import { durationLabel, emptyMeeting, joinTranscript, meetingDay, meetingNames, minutesSlides, minutesText, type MeetingFields } from '../lib/boardMeeting'

export interface MeetingSource {
  /** 프로젝트 드라이브 03.회의록 에 새 파일로 · 프로젝트에 드라이브 폴더가 없으면 null */
  upload(file: File, projectId: string, day: string): Promise<{ url: string; folderUrl: string; path: string } | null>
  /** 보고 · 결재 '회의록' */
  saveMinutes(p: { title: string; content: string; projectId: string | null; boardId: string }): Promise<void>
}
type Phase = 'idle' | 'starting' | 'stopping' | 'recording' | 'paused' | 'saving' | 'done' | 'error'
type SR = { lang: string; continuous: boolean; interimResults: boolean; start(): void; stop(): void; abort(): void; onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error: string }) => void) | null }
const speechCtor = (): (new () => SR) | null => {
  const w = window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR; wklyDesktop?: unknown }
  if (isAppleTouch()) return null // iPad에서는 음성 인식이 녹음 중인 마이크를 다시 열지 않게 한다.
  if (w.wklyDesktop) return null // PC 프로그램(일렉트론)은 구글 음성 인식 열쇠가 없어 늘 실패
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null
}
const clock = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

export function BoardMeeting({ boardId, projectId, boardTitle, source, hidden, onClose, onLive, onSlides, onNote, toast }: {
  boardId: string
  projectId: string | null
  boardTitle: string
  source?: MeetingSource
  hidden: boolean
  onClose: () => void
  onLive: (live: boolean) => void
  onSlides: (specs: SlideSpec[]) => Promise<number>
  /** 녹음을 끝내면 회의록 노트로 (2026-12-26 · 저절로) */
  onNote?: (d: { fields: MeetingFields; startMs: number; audioUrl: string | null }) => void
  toast: (t: string) => void
}) {
  const [phase, setPhase] = useState<Phase>('idle')
  const [f, setF] = useState<MeetingFields>(() => emptyMeeting(boardTitle))
  const [sec, setSec] = useState(0)
  const [interim, setInterim] = useState('')
  const [hear, setHear] = useState<'on' | 'off' | 'none'>(() => (speechCtor() ? 'off' : 'none'))
  const [saved, setSaved] = useState<{ url: string; folderUrl: string; path: string } | null>(null)
  const [audio, setAudio] = useState<{ url: string; name: string } | null>(null)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<{ slides?: boolean; minutes?: boolean }>({})
  const start = useRef(0)
  const media = useRef<MeetingCapture | null>(null)
  const pending = useRef<symbol | null>(null)
  const [micLost, setMicLost] = useState(false)
  const [inputState, setInputState] = useState<InputState>('unknown')
  const meter = useRef<HTMLMeterElement | null>(null)
  const micCheck = useRef<ReturnType<typeof prepareMicCheck> | null>(null)
  const restorePlayback = useRef<(() => void) | undefined>(undefined)
  const resetPlayback = () => { restorePlayback.current?.(); restorePlayback.current = undefined }
  const stream = useRef<MediaStream | null>(null)
  const sr = useRef<SR | null>(null)
  const want = useRef(false) // 받아쓰기를 이어 갈지 (멈추면 브라우저가 끊으니 다시 켬)
  const latest = useRef(f)
  latest.current = f
  const set = (k: keyof MeetingFields, v: string) => setF(o => ({ ...o, [k]: v }))
  const live = phase === 'recording' || phase === 'paused'

  useEffect(() => { onLive(live) }, [live, onLive])
  useEffect(() => {
    if (phase !== 'recording') return
    const t = window.setInterval(() => setSec(s => s + 1), 1000)
    return () => window.clearInterval(t)
  }, [phase])
  const stopHearing = () => { want.current = false; try { sr.current?.abort() } catch { /* already stopped */ } sr.current = null; setInterim('') }
  const release = () => {
    stopHearing()
    stream.current?.getTracks().forEach(t => t.stop())
    stream.current = null
    micCheck.current?.close()
    micCheck.current = null
  }
  useEffect(() => () => { if (audio) URL.revokeObjectURL(audio.url) }, [audio])
  useEffect(() => () => { pending.current = null; media.current?.discard(); release(); resetPlayback() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  // 녹음 중 화면을 닫으려 하면 묻기 (녹음이 사라짐)
  useEffect(() => {
    if (!live) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [live])

  const startSpeech = () => {
    const C = speechCtor()
    if (!C) return
    const r = new C()
    r.lang = 'ko-KR'
    r.continuous = true
    r.interimResults = true
    r.onresult = e => {
      let mid = ''
      const fin: string[] = []
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const res = e.results[i]
        if (res.isFinal) fin.push(res[0].transcript)
        else mid += res[0].transcript
      }
      if (fin.length) setF(o => ({ ...o, transcript: joinTranscript([o.transcript, ...fin]) }))
      setInterim(mid.trim())
    }
    r.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed' || e.error === 'network') { want.current = false; setHear('none'); setMsg(e.error === 'network' ? '받아쓰기 서버에 닿지 못했습니다 — 녹음만 저장합니다.' : '이 브라우저는 받아쓰기를 막았습니다 — 녹음만 저장합니다.') }
    }
    r.onend = () => { if (want.current) { try { r.start() } catch { /* restarting too fast */ } } }
    want.current = true
    sr.current = r
    r.start()
    setHear('on')
  }
  const hearStart = () => {
    try { startSpeech() } catch { stopHearing(); setHear('none') }
  }

  const preview = (blob: Blob) => setAudio({ url: URL.createObjectURL(blob), name: meetingNames(start.current, blob.type).audio })
  useEffect(() => {
    const mic = stream.current
    if (phase !== 'recording' || !mic) return
    const stopWatching = watchMicInput(mic, setMicLost)
    const stopMeter = micCheck.current?.watch(mic, meter.current, setInputState)
    return () => { stopWatching(); stopMeter?.() }
  }, [phase])

  // 권한 창이 응답하지 않더라도 취소할 수 있다. 뒤늦은 응답은 새 녹음에 섞지 않는다.
  const cancelStart = () => {
    if (!pending.current) return
    pending.current = null
    release()
    setPhase('idle')
    setMsg(micPermissionHelp())
  }
  const begin = async () => {
    if (pending.current || media.current) return
    const request = Symbol()
    pending.current = request
    setMicLost(false)
    setInputState('unknown')
    resetPlayback()
    micCheck.current = prepareMicCheck()
    setPhase('starting')
    setMsg('')
    try {
      const mic = await openMeetingMic()
      if (pending.current !== request) { mic.getTracks().forEach(t => t.stop()); return }
      stream.current = mic
      media.current = startMeetingCapture(mic, partial => {
        media.current = null
        release()
        if (partial) preview(partial)
        setPhase('error')
        setMsg(interruptedMessage(partial))
      })
      start.current = Date.now()
      setSec(0)
      setSaved(null)
      setAudio(null)
      setDone({})
      setPhase('recording')
      hearStart()
    } catch (e) {
      if (pending.current !== request) return
      release()
      setPhase('error')
      setMsg(e instanceof Error ? e.message : '녹음을 시작하지 못했습니다.')
    } finally {
      if (pending.current === request) pending.current = null
    }
  }
  const pause = () => { media.current?.pause(); stopHearing(); setPhase('paused') }
  const resume = () => { media.current?.resume(); setPhase('recording'); if (hear !== 'none') hearStart() }

  /** 드라이브에 녹음 · 받아쓴 글 (끝낼 때 저절로) */
  const store = async (blob: Blob, mime: string, transcript: string): Promise<string | null> => {
    const names = meetingNames(start.current, mime)
    preview(blob)
    if (!projectId || !source) {
      setPhase('done')
      setMsg(projectId ? '' : '프로젝트에 묶이지 않은 보드라 드라이브 자리가 없습니다 — 녹음은 아래에서 내려받아 두세요.')
      return null
    }
    setPhase('saving')
    try {
      const day = meetingDay(start.current)
      const a = await source.upload(new File([blob], names.audio, { type: mime }), projectId, day)
      if (!a) { setMsg('이 프로젝트에 드라이브 폴더가 아직 없습니다 — 프로젝트 화면에서 드라이브 폴더를 먼저 이어 주세요. 녹음은 아래에서 내려받을 수 있습니다.'); setPhase('done'); return null }
      setSaved(a)
      if (transcript.trim()) await source.upload(new File([transcript], names.transcript, { type: 'text/plain' }), projectId, day)
      toast(`녹음${transcript.trim() ? ' · 받아쓴 글' : ''}을 드라이브 ${a.path.replace(/\//g, ' › ')} 에 저장했습니다.`)
      setPhase('done')
      return a.url || null
    } catch (e) {
      setMsg(`드라이브에 저장하지 못했습니다 — ${e instanceof Error ? e.message : '다시 시도해 주세요'}. 녹음은 아래에서 내려받을 수 있습니다.`)
      setPhase('done')
      return null
    }
  }
  const finish = () => {
    const r = media.current
    if (!r) return
    stopHearing()
    setPhase('stopping')
    r.finish(blob => {
      release()
      media.current = null
      const fields = latest.current
      void store(blob, blob.type, fields.transcript).then(url => { if ([fields.transcript, fields.agenda, fields.decisions, fields.todos].some(t => t.trim())) onNote?.({ fields: latest.current, startMs: start.current, audioUrl: url }) })
    })
  }

  const toSlides = async () => {
    setBusy(true)
    try { const n = await onSlides(minutesSlides(f, start.current || Date.now())); if (n) setDone(d => ({ ...d, slides: true })) } finally { setBusy(false) }
  }
  const toMinutes = async () => {
    if (!source) return
    setBusy(true)
    try {
      const content = minutesText(f, { startMs: start.current || Date.now(), sec, audioUrl: saved?.url })
      if (projectId) {
        const names = meetingNames(start.current || Date.now(), 'audio/webm')
        await source.upload(new File([content], names.minutes, { type: 'text/plain' }), projectId, meetingDay(start.current || Date.now())).catch(() => null)
      }
      await source.saveMinutes({ title: `회의록 · ${f.title.trim() || boardTitle || '회의'}`, content, projectId, boardId })
      setDone(d => ({ ...d, minutes: true }))
      toast('보고 · 결재에 회의록으로 저장했습니다. 그 회의록을 열면 할 일 줄을 골라 할 일로 만들 수 있습니다.')
    } catch (e) {
      toast(e instanceof Error ? e.message : '회의록을 저장하지 못했습니다.')
    } finally {
      setBusy(false)
    }
  }
  const area = (k: keyof MeetingFields, label: string, ph: string, rows = 2) => (
    <label className="bmeet-field"><span>{label}</span><textarea value={f[k]} rows={rows} placeholder={ph} onChange={e => set(k, e.target.value)} onKeyDown={e => e.stopPropagation()} /></label>
  )
  const close = () => { if (live) toast('녹음은 계속됩니다. 머리 줄의 마이크 단추로 다시 열어 끝낼 수 있습니다.'); onClose() }
  const hasText = !!(f.transcript.trim() || f.agenda.trim() || f.decisions.trim() || f.todos.trim())

  return (
    <div className="slide-insert bmeet" role="dialog" aria-label="회의 녹음" hidden={hidden} onKeyDown={e => { if (e.key === 'Escape') close() }}>
      <div className="slide-insert-head">
        <b><Mic size={14} aria-hidden="true" /> 회의 녹음</b>
        {live && <span className="bmeet-live" role="status"><i className={phase === 'recording' ? 'on' : ''} />{phase === 'recording' ? '녹음 중' : '일시 정지'} <span className="t-meta">{clock(sec)}</span></span>}
        <button type="button" className="icon-btn" onClick={close} title="창 닫기 (녹음은 계속)" aria-label="창 닫기"><X size={14} /></button>
      </div>
      <div className="bmeet-body">
        <div className="bmeet-row">
          {(phase === 'idle' || phase === 'error' || phase === 'done') && <button type="button" className="btn btn-primary btn-sm" onClick={() => void begin()}><Mic size={13} /> {phase === 'done' ? '새로 녹음' : '녹음 시작'}</button>}
          {phase === 'recording' && <button type="button" className="btn btn-outline btn-sm" onClick={pause}><Pause size={13} /> 일시 정지</button>}
          {phase === 'paused' && <button type="button" className="btn btn-outline btn-sm" onClick={resume}><Play size={13} /> 계속</button>}
          {live && <button type="button" className="btn btn-primary btn-sm" onClick={finish}><Square size={13} /> 끝내고 저장</button>}
          {phase === 'starting' && <span role="status">마이크 권한을 확인하는 중… <button type="button" className="btn btn-outline btn-sm" onClick={cancelStart}>녹음 요청 취소</button></span>}
          {phase === 'recording' && isAppleTouch() && (
            <span className="t-cap" hidden={inputState === 'unknown' || micLost}>
              마이크 입력 <meter ref={meter} min={0} max={1} aria-label="마이크 입력 크기" />
              {inputState === 'silent' && <span className="err" role="alert"> 소리가 감지되지 않습니다. 마이크에 말해 보고 연결된 이어폰을 확인하세요.</span>}
            </span>
          )}
          {phase === 'recording' && micLost && <span className="err" role="alert">{micUnavailable}</span>}
          {phase === 'stopping' && <span role="status">녹음 파일을 만드는 중…</span>}
          {phase === 'saving' && <span className="t-small">드라이브에 저장하는 중…</span>}
          {saved && <a className="btn btn-outline btn-sm" href={saved.folderUrl} target="_blank" rel="noreferrer" data-external><FolderOpen size={13} /> 드라이브 폴더</a>}
          {audio && <a className="btn btn-ghost btn-sm" href={audio.url} download={audio.name}>녹음 내려받기</a>}
        </div>
        {audio && <audio controls preload="metadata" src={audio.url} aria-label="회의 녹음 재생" onPlay={() => { resetPlayback(); restorePlayback.current = meetingAudioMode('playback') }} onPause={resetPlayback} onEnded={resetPlayback} onError={resetPlayback} style={{ width: '100%' }} />}
        <p className="t-cap">
          {live ? '참석자에게 이 회의가 녹음된다는 것을 알려 주세요. ' : ''}
          {hear === 'none' ? '자동 받아쓰기 없이 녹음합니다. 녹음 중에는 이 화면을 켜 두세요. ' : '받아쓰기는 브라우저 음성 인식(무료)이라 틀린 곳이 있을 수 있습니다 — 고쳐 쓰세요. '}
          {projectId ? '끝내면 녹음 · 받아쓴 글이 이 프로젝트 드라이브 01.협의자료 › 03.회의록 › 날짜_회의 에 저장됩니다.' : '프로젝트 보드에서 녹음하면 드라이브에 저절로 저장됩니다.'}
        </p>
        {msg && <p className="err">{msg}</p>}
        <div className="bmeet-grid">
          <label className="bmeet-field"><span>제목</span><input value={f.title} onChange={e => set('title', e.target.value)} onKeyDown={e => e.stopPropagation()} placeholder="회의 이름" /></label>
          <label className="bmeet-field"><span>장소</span><input value={f.where} onChange={e => set('where', e.target.value)} onKeyDown={e => e.stopPropagation()} placeholder="예: 사무실 · Meet" /></label>
          <label className="bmeet-field"><span>참석</span><input value={f.who} onChange={e => set('who', e.target.value)} onKeyDown={e => e.stopPropagation()} placeholder="이름을 쉼표로" /></label>
        </div>
        {area('agenda', '안건 · 논의', '한 줄에 하나 — 글머리는 저절로')}
        {area('decisions', '결정 사항', '한 줄에 하나')}
        {area('todos', '할 일 (담당 · 기한)', '예: 견적서 보내기 · 김담당 · 12/24')}
        <label className="bmeet-field"><span>받아쓴 글{hear === 'on' && live ? ' (듣는 중)' : ''}</span>
          <textarea value={f.transcript} rows={5} placeholder={hear === 'none' ? '필요한 내용을 직접 적거나 받아쓴 글을 붙여 넣으세요.' : '녹음을 시작하면 말한 내용이 여기에 적힙니다.'} onChange={e => set('transcript', e.target.value)} onKeyDown={e => e.stopPropagation()} />
        </label>
        {interim && <p className="bmeet-interim t-cap" aria-live="polite">{interim}</p>}
      </div>
      <div className="slide-insert-foot">
        <span className="t-cap grow">{sec > 0 ? `녹음 ${durationLabel(sec)}` : ''}</span>
        <button type="button" className="btn btn-outline btn-sm" onClick={() => void toSlides()} disabled={busy || !hasText} title="회의록 한 장 + 받아쓴 글 장들을 보드 끝에 넣음"><Presentation size={13} /> {done.slides ? '슬라이드 다시 넣기' : '보드에 회의록 넣기'}</button>
        {source && <button type="button" className="btn btn-primary btn-sm" onClick={() => void toMinutes()} disabled={busy || !hasText || live} title="보고 · 결재 '회의록'으로 저장 (드라이브에도 회의록 글 파일) — 거기서 할 일 줄을 골라 할 일로"><Save size={13} /> {done.minutes ? '회의록 저장됨' : '회의록으로 저장'}</button>}
      </div>
    </div>
  )
}
