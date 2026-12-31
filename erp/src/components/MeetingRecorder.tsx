import { useEffect, useRef, useState } from 'react'
import { Mic, MonitorSpeaker, Pause, Play, Square, Upload, Video } from 'lucide-react'
import { useApp } from '../lib/app'
import type { MeetingRecording } from '../lib/types'
import { meetingNames } from '../lib/boardMeeting'
import { interruptedMessage, isAppleTouch, meetingAudioMode, micPermissionHelp, micUnavailable, openMeetingMic, prepareMicCheck, startMeetingCapture, watchMicInput, type InputState, type MeetingCapture } from '../lib/meetingCapture'
import { desktop } from '../lib/desktop'
import { watchMeetingRecording, MeetingStartUncertainError } from '../lib/meetingProgress'

/**
 * 회의록 AI (대표 지시 2026-10-18 · 방법 B)
 *  - 음성 직접 받아쓰기는 중지. 외부에서 받아쓴 텍스트를 올리면
 *    서버(meeting-minutes)가 Claude로 회의록 초안을 정리한다(API 별도 과금).
 *  - 녹음 중 참석자에게 기록됨을 알리는 안내를 띄운다. 30일 지난 원본은 후속 처리 때 정리 대상.
 *  - AI 는 초안만: 결과를 회의록 내용 칸에 채우면 사람이 고쳐서 올린다.
 *  - 구글 Meet (대표 지시 2026-10-20 · 방법 A): 'Meet 회의 열기' + '마이크 + Meet 소리' 녹음.
 *    크롬 · 엣지는 Meet 탭 소리를, 윈도우 PC 프로그램(1.23+)은 컴퓨터 소리를 마이크와 섞어 녹음한다.
 */
type Source = 'mic' | 'meet'

/** Meet 소리를 함께 녹음할 수 있는 곳: PC 크롬 · 엣지(탭 소리) · 윈도우 PC 프로그램 1.23+(컴퓨터 소리) */
function meetSupport(): { ok: boolean; why?: string } {
  const app = desktop()
  if (app) {
    if (app.platform !== 'win32') return { ok: false, why: '맥 PC 프로그램은 컴퓨터 소리를 녹음할 수 없습니다. 크롬에서 인트라넷을 열어 녹음해 주세요.' }
    const [maj, min] = app.version.split('.').map(Number)
    if (maj < 1 || (maj === 1 && min < 23)) return { ok: false, why: '지금 PC 프로그램에서는 Meet 소리를 녹음할 수 없습니다. 크롬에서 인트라넷을 열어 녹음해 주세요.' }
    return { ok: true }
  }
  if (isAppleTouch() || !navigator.mediaDevices?.getDisplayMedia || window.matchMedia?.('(pointer: coarse)').matches) return { ok: false, why: '휴대폰 · 태블릿에서는 마이크로 녹음할 수 있습니다. 녹음 중에는 이 화면을 켜 두세요. Meet 탭 소리까지 녹음하려면 PC 크롬을 사용하세요.' }
  return { ok: true }
}
type Phase = 'idle' | 'starting' | 'stopping' | 'recording' | 'paused' | 'uploading' | 'processing' | 'done' | 'error'

const clock = (s: number) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`

export function MeetingRecorder({ title, onResult }: { title: string; onResult: (minutes: string, transcript: string) => void }) {
  const { api } = useApp()
  const [phase, setPhase] = useState<Phase>('idle')
  const [attendees, setAttendees] = useState('')
  const [sec, setSec] = useState(0)
  const [msg, setMsg] = useState('')
  const [rec, setRec] = useState<MeetingRecording | null>(null)
  const [needsReview, setNeedsReview] = useState(false)
  const onResultRef = useRef(onResult)
  onResultRef.current = onResult
  const [showText, setShowText] = useState(false)
  const media = useRef<MeetingCapture | null>(null)
  const pending = useRef<symbol | null>(null)
  const [micLost, setMicLost] = useState(false)
  const [inputState, setInputState] = useState<InputState>('unknown')
  const meter = useRef<HTMLMeterElement | null>(null)
  const micCheck = useRef<ReturnType<typeof prepareMicCheck> | null>(null)
  const restorePlayback = useRef<(() => void) | undefined>(undefined)
  const resetPlayback = () => { restorePlayback.current?.(); restorePlayback.current = undefined }
  const startedAt = useRef(0)
  const [audio, setAudio] = useState<{ url: string; name: string } | null>(null)
  const preview = (blob: Blob) => {
    const name = meetingNames(startedAt.current, blob.type).audio
    setAudio({ url: URL.createObjectURL(blob), name })
    return name
  }
  const streams = useRef<MediaStream[]>([])
  const audioCtx = useRef<AudioContext | null>(null)
  const [source, setSource] = useState<Source>('mic')
  const [note, setNote] = useState('')
  const [audioSaved, setAudioSaved] = useState(false)
  const meet = meetSupport()
  const release = () => {
    streams.current.forEach(s => s.getTracks().forEach(t => t.stop()))
    streams.current = []
    void audioCtx.current?.close().catch(() => undefined)
    audioCtx.current = null
    micCheck.current?.close()
    micCheck.current = null
  }
  const fileRef = useRef<HTMLInputElement>(null)

  // 녹음 시간
  useEffect(() => {
    if (phase !== 'recording') return
    const t = window.setInterval(() => setSec(s => s + 1), 1000)
    return () => window.clearInterval(t)
  }, [phase])
  // 화면을 떠나면 마이크 끄기
  useEffect(() => () => { pending.current = null; media.current?.discard(); release(); resetPlayback() }, [])
  useEffect(() => () => { if (audio) URL.revokeObjectURL(audio.url) }, [audio])
  // AI 정리 진행 확인 (5초마다, 최대 20분)
  useEffect(() => {
    if (phase !== 'processing' || !rec) return
    return watchMeetingRecording({ id: rec.id, read: id => api.getMeetingRecording(id), finish: result => {
      if (result.record) setRec(result.record)
      if (result.kind === 'done') {
        setNeedsReview(false)
        setPhase('done')
        onResultRef.current(result.record.minutes ?? '', result.record.transcript ?? '')
      } else if (result.record?.status === '실패' && result.record.audio_path && result.message.startsWith('음성 직접 받아쓰기는 중지')) {
        // 음성 원본은 저장됐고, 텍스트가 없어서 AI 정리만 건너뛴 경우.
        setNeedsReview(false)
        setAudioSaved(true)
        setPhase('idle')
      } else {
        setNeedsReview(result.needsReview)
        setPhase('error')
        setMsg(result.message)
      }
    } })
  }, [phase, rec?.id, api])

  useEffect(() => {
    const mic = streams.current[0]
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
  const start = async () => {
    if (pending.current || media.current) return
    const request = Symbol()
    pending.current = request
    setMicLost(false)
    setInputState('unknown')
    resetPlayback()
    micCheck.current = prepareMicCheck()
    setPhase('starting')
    setMsg('')
    setAudioSaved(false)
    setNote('')
    try {
      let s = await openMeetingMic()
      if (pending.current !== request) { s.getTracks().forEach(t => t.stop()); return }
      streams.current = [s]
      if (source === 'meet') {
        // Meet 소리: 크롬은 공유 창에서 Meet 탭 + '탭 오디오 공유', 윈도우 PC 프로그램은 컴퓨터 소리
        let disp: MediaStream
        try {
          disp = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } } as DisplayMediaStreamOptions)
        } catch {
          throw new Error('Meet 소리 공유를 취소했습니다. 다시 누르고 공유 창에서 Meet 탭을 골라 주세요.')
        }
        if (pending.current !== request) { disp.getTracks().forEach(t => t.stop()); return }
        streams.current.push(disp)
        const meetAudio = disp.getAudioTracks()
        if (!meetAudio.length) {
          throw new Error("Meet 소리가 들어오지 않았습니다. 공유 창에서 'Chrome 탭' › Meet 탭을 고르고 아래 '탭 오디오도 공유'를 켜 주세요.")
        }
        // 마이크 + Meet 소리를 한 줄로 섞어 녹음 (영상은 쓰지 않음)
        const ctx = new AudioContext()
        audioCtx.current = ctx
        const dest = ctx.createMediaStreamDestination()
        ctx.createMediaStreamSource(s).connect(dest)
        ctx.createMediaStreamSource(new MediaStream(meetAudio)).connect(dest)
        meetAudio[0].addEventListener('ended', () => setNote('Meet 소리 공유가 끝났습니다. 마이크 소리만 계속 녹음합니다.'))
        s = dest.stream
        streams.current.push(s)
      }
      media.current = startMeetingCapture(s, partial => {
        media.current = null
        release()
        if (partial) preview(partial)
        setPhase('error')
        setMsg(interruptedMessage(partial))
      }, source === 'meet' ? 48000 : 32000)
      startedAt.current = Date.now()
      setAudio(null)
      setSec(0)
      setPhase('recording')
    } catch (e) {
      if (pending.current !== request) return
      release()
      setPhase('error')
      setMsg(e instanceof Error ? e.message : '녹음을 시작하지 못했습니다.')
    } finally {
      if (pending.current === request) pending.current = null
    }
  }
  const pause = () => {
    media.current?.pause()
    setPhase('paused')
  }
  const resume = () => {
    media.current?.resume()
    setPhase('recording')
  }
  const send = async (blob: Blob, filename?: string, duration?: number) => {
    setPhase('uploading')
    setMsg('')
    setAudioSaved(false)
    try {
      const r = await api.startMeetingMinutes(blob, { title, attendees: attendees.trim(), duration_sec: duration, filename })
      setRec(r)
      setPhase('processing')
    } catch (e) {
      if (e instanceof MeetingStartUncertainError) {
        setRec(e.record)
        setNeedsReview(true)
      }
      setPhase('error')
      setMsg(e instanceof Error ? e.message : '녹음을 올리지 못했습니다.')
    }
  }
  const stop = () => {
    const r = media.current
    if (!r) return
    setPhase('stopping')
    r.finish(blob => {
      media.current = null
      release()
      const name = preview(blob)
      void send(blob, name, sec)
    })
  }

  return (
    <div className="meet-rec">
      <div className="meet-rec-head">
        <b><Mic size={14} style={{ verticalAlign: -2 }} aria-hidden="true" /> 회의록 AI</b>
        <span className="t-cap">받아쓴 텍스트를 올리면 AI가 회의록 초안을 정리합니다. 음성 직접 받아쓰기는 현재 지원하지 않습니다.</span>
      </div>
      {(phase === 'idle' || (phase === 'error' && !needsReview)) && (
        <>
          <div className="row gap-6" style={{ flexWrap: 'wrap' }}>
            <a className="btn btn-outline btn-sm" href="https://meet.google.com/new" target="_blank" rel="noreferrer" data-external title="새 구글 Meet 회의를 새 창으로 엽니다. 링크를 참석자에게 보내세요.">
              <Video size={13} /> Meet 회의 열기
            </a>
            <div className="seg" role="radiogroup" aria-label="녹음할 소리">
              <button type="button" role="radio" aria-checked={source === 'mic'} className={source === 'mic' ? 'on' : ''} onClick={() => setSource('mic')}>
                <Mic size={12} /> 마이크만
              </button>
              <button type="button" role="radio" aria-checked={source === 'meet'} className={source === 'meet' ? 'on' : ''} disabled={!meet.ok} onClick={() => setSource('meet')} title={meet.why ?? 'Meet 상대방 목소리까지 함께 녹음'}>
                <MonitorSpeaker size={12} /> 마이크 + Meet 소리
              </button>
            </div>
          </div>
          {source === 'meet' ? (
            <span className="t-cap">
              {desktop() ? '녹음 시작을 누르면 컴퓨터에서 나는 소리(크롬의 Meet 상대방 목소리)와 내 마이크를 함께 녹음합니다. 다른 소리(음악 · 영상)는 꺼 두세요.' : "녹음 시작 › 공유 창에서 'Chrome 탭' › Meet 탭을 고르고 '탭 오디오도 공유'를 켠 뒤 공유를 누르세요. 화면은 녹화하지 않고 소리만 씁니다."}
            </span>
          ) : (
            !meet.ok && <span className="t-cap">{meet.why}</span>
          )}
          <input className="input" value={attendees} onChange={e => setAttendees(e.target.value)} placeholder="참석자 (선택 · 회의록 정리에 참고할 이름)" aria-label="참석자" />
          <span className="t-cap">
            클로바노트 등에서 받아쓴 텍스트(.txt)를 올리면 AI가 회의록으로 정리합니다. (음성 파일 직접 받아쓰기는 현재 중지 — 클로바노트에서 받아쓴 뒤 .txt로 내보내 올려 주세요)
          </span>
          <span className="t-cap">회의록 정리는 Claude API 비용이 발생하며 AI 사용·비용 화면의 한도·집계와 별도로 처리됩니다. 녹음·음성 파일만으로는 회의록을 만들 수 없습니다.</span>
          <div className="row gap-6" style={{ flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-blue btn-sm" onClick={start}>
              <Mic size={13} /> 녹음 시작
            </button>
            <button type="button" className="btn btn-outline btn-sm" onClick={() => fileRef.current?.click()}>
              <Upload size={13} /> 받아쓰기(.txt) · 녹음 파일 올리기
            </button>
            <input
              ref={fileRef}
              type="file"
              accept=".txt,.md,text/plain,text/markdown,audio/*,video/mp4,video/webm"
              hidden
              onChange={e => {
                const f = e.target.files?.[0]
                if (f) void send(f, f.name)
                e.target.value = ''
              }}
            />
          </div>
        </>
      )}
      {(phase === 'recording' || phase === 'paused') && (
        <>
          <div className="meet-rec-live" role="status">
            <span className={`dot${phase === 'recording' ? ' on' : ''}`} />
            <b>{phase === 'recording' ? '녹음 중' : '일시 정지'}</b>
            <span className="t-meta">{clock(sec)}</span>
            <span className="t-cap grow">참석자에게 이 회의가 기록된다는 것을 알려 주세요.{source === 'meet' ? ' (마이크 + Meet 소리)' : ''}</span>
          </div>
          {note && <span className="t-cap t-red">{note}</span>}
          <div className="row gap-6">
            {phase === 'recording' ? (
              <button type="button" className="btn btn-outline btn-sm" onClick={pause}>
                <Pause size={13} /> 일시 정지
              </button>
            ) : (
              <button type="button" className="btn btn-outline btn-sm" onClick={resume}>
                <Play size={13} /> 계속
              </button>
            )}
            <button type="button" className="btn btn-yellow btn-sm" onClick={stop}>
              <Square size={13} /> 녹음 종료·원본 업로드
            </button>
          </div>
        </>
      )}
      {phase === 'starting' && <span role="status">마이크 권한을 확인하는 중… <button type="button" className="btn btn-outline btn-sm" onClick={cancelStart}>녹음 요청 취소</button></span>}
      {phase === 'recording' && isAppleTouch() && (
        <span className="t-cap" hidden={inputState === 'unknown' || micLost}>
          마이크 입력 <meter ref={meter} min={0} max={1} aria-label="마이크 입력 크기" />
          {inputState === 'silent' && <span className="err" role="alert"> 소리가 감지되지 않습니다. 마이크에 말해 보고 연결된 이어폰을 확인하세요.</span>}
        </span>
      )}
      {phase === 'recording' && micLost && <span className="err" role="alert">{micUnavailable}</span>}
      {phase === 'stopping' && <span role="status">녹음 파일을 만드는 중…</span>}
      {audio && (
        <div className="col gap-4">
          <audio controls preload="metadata" src={audio.url} aria-label="회의 녹음 재생" onPlay={() => { resetPlayback(); restorePlayback.current = meetingAudioMode('playback') }} onPause={resetPlayback} onEnded={resetPlayback} onError={resetPlayback} style={{ width: '100%' }} />
          <a className="link-btn t-cap" href={audio.url} download={audio.name}>녹음 내려받기</a>
          <span className="t-cap">녹음 파일을 기기에 보관하려면 화면을 닫기 전에 내려받아 주세요.</span>
        </div>
      )}
      {audioSaved && <span role="status" className="t-small">녹음 원본을 올렸습니다. AI 회의록이 필요하면 받아쓴 텍스트(.txt)를 별도로 올려 주세요.</span>}
      {phase === 'uploading' && <span className="t-small">파일을 올리는 중…</span>}
      {phase === 'error' && needsReview && rec && <button type="button" className="btn btn-outline btn-sm" onClick={() => { setMsg(''); setPhase('processing') }}>같은 기록의 상태만 다시 확인</button>}
      {phase === 'processing' && <span className="t-small">서버에서 파일을 확인하고 회의록 정리를 처리 중입니다. 음성 파일만 올렸다면 받아쓰기 텍스트가 필요하다는 안내가 표시됩니다.</span>}
      {phase === 'done' && (
        <div className="col gap-4">
          <span className="t-small t-blue">✓ 회의록 초안을 아래 내용 칸에 채웠습니다. 확인 · 수정한 뒤 올려 주세요.</span>
          {rec?.transcript && (
            <>
              <button type="button" className="link-btn t-cap" onClick={() => setShowText(v => !v)}>
                {showText ? '받아쓰기 원문 접기' : '받아쓰기 원문 보기'}
              </button>
              {showText && <pre className="meet-rec-text">{rec.transcript}</pre>}
            </>
          )}
        </div>
      )}
      {msg && <span className="err">{msg}</span>}
    </div>
  )
}
