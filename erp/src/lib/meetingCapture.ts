// 화이트보드와 보고 · 결재의 마이크 녹음. iPad는 데스크톱 사이트에서도 Mac으로 표시될 수 있다.
export function isAppleTouch(device: Pick<Navigator, 'userAgent' | 'platform' | 'maxTouchPoints'> = navigator) {
  return /iPad|iPhone|iPod/.test(device.userAgent) || (device.platform === 'MacIntel' && device.maxTouchPoints > 1)
}

export function micPermissionHelp() {
  if (!isAppleTouch()) return '브라우저의 사이트 설정과 기기 설정에서 마이크를 허용해 주세요.'
  if (/CriOS/i.test(navigator.userAgent)) {
    return '설정 › 앱 › Chrome에서 마이크를 켜고 인트라넷의 마이크 요청을 허용해 주세요. 주소창 왼쪽에 마이크 아이콘이 보이면 눌러서 권한을 확인하세요.'
  }
  return 'Safari에서는 인트라넷 주소창의 페이지 메뉴 › 웹사이트 설정 › 마이크에서 허용을 선택하세요. Chrome은 설정 › 앱 › Chrome에서 마이크를 켜세요.'
}

// 다른 앱이나 통화가 마이크를 가져가면 녹음 시간이 흘러도 입력이 끊길 수 있다.
export function watchMicInput(stream: MediaStream, update: (unavailable: boolean) => void) {
  const tracks = stream.getAudioTracks()
  const events = ['mute', 'unmute', 'ended']
  const check = () => update(!tracks.some(t => t.readyState === 'live' && t.enabled && !t.muted))
  for (const t of tracks) for (const event of events) t.addEventListener(event, check)
  check()
  return () => {
    for (const t of tracks) for (const event of events) t.removeEventListener(event, check)
  }
}

export const micUnavailable = '마이크 입력이 끊겼습니다. 다른 통화나 녹음 앱을 닫고 이 화면으로 돌아와 주세요.'

// iPadOS는 마이크 사용 중과 재생 중의 출력 경로 · 음량이 다를 수 있다.
// 지원하는 브라우저에서만 전환하고 사용이 끝나면 페이지의 원래 상태로 돌린다.
export function meetingAudioMode(type: 'play-and-record' | 'playback') {
  if (!isAppleTouch()) return
  try {
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession
    if (!session) return
    const previous = session.type
    session.type = type
    return () => {
      try { if (session.type === type) session.type = previous } catch { /* 선택 기능 */ }
    }
  } catch { return }
}

export type InputState = 'unknown' | 'checking' | 'sound' | 'silent'
export function inputPeak(samples: Float32Array) {
  let peak = 0
  for (const value of samples) peak = Math.max(peak, Math.abs(value))
  return peak
}

// 마이크를 다시 열지 않고 같은 스트림의 입력만 확인한다. 스피커에는 연결하지 않는다.
export function prepareMicCheck() {
  const restore = meetingAudioMode('play-and-record')
  let ctx: AudioContext | undefined
  let timer: number | undefined
  let received = false
  let retried = false
  try {
    if (isAppleTouch() && typeof AudioContext !== 'undefined') {
      ctx = new AudioContext()
      void ctx.resume().catch(() => undefined)
    }
  } catch { /* 측정할 수 없어도 원래 녹음은 유지 */ }
  return {
    watch(stream: MediaStream, meter: HTMLMeterElement | null, report: (state: InputState) => void) {
      const audio = ctx
      if (!audio || !meter) return
      try {
        const input = audio.createMediaStreamSource(stream)
        const analyser = audio.createAnalyser()
        analyser.fftSize = 2048
        input.connect(analyser)
        const samples = new Float32Array(analyser.fftSize)
        let quiet = 0
        let state: InputState = 'checking'
        report(state)
        timer = window.setInterval(() => {
          const track = stream.getAudioTracks()[0]
          if (audio.state !== 'running' || !track || track.muted || track.readyState !== 'live') {
            meter.value = 0
            quiet = 0
            if (state !== 'unknown') { state = 'unknown'; report(state) }
            return
          }
          analyser.getFloatTimeDomainData(samples)
          const peak = inputPeak(samples)
          meter.value = Math.min(1, Math.sqrt(peak * 3))
          if (peak > 0.0003) { quiet = 0; received = true }
          else quiet++
          // 처음부터 무음일 때 한 번만 음성 처리를 해제한다. 기존 녹음 조각은 유지.
          if (!received && !retried && quiet === 32 && track.applyConstraints) {
            retried = true
            void track.applyConstraints({ echoCancellation: false, noiseSuppression: false, autoGainControl: false }).catch(() => undefined)
          }
          const next = quiet >= 48 ? 'silent' : received ? 'sound' : 'checking'
          if (state !== next) { state = next; report(next) }
        }, 125)
        return () => {
          window.clearInterval(timer)
          input.disconnect()
          analyser.disconnect()
        }
      } catch { report('unknown'); return }
    },
    close() {
      window.clearInterval(timer)
      void ctx?.close().catch(() => undefined)
      restore?.()
    },
  }
}

export async function openMeetingMic() {
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
    throw new Error('이 화면에서 녹음을 지원하지 않습니다. 최신 브라우저에서 인트라넷 HTTPS 주소를 직접 열어 주세요.')
  }
  const apple = isAppleTouch()
  try {
    return await navigator.mediaDevices.getUserMedia({ audio: apple ? true : { echoCancellation: true, noiseSuppression: true } })
  } catch (error) {
    const name = (error as DOMException)?.name
    if (name === 'NotAllowedError' || name === 'SecurityError') {
      throw new Error('마이크 접근이 차단됐습니다. ' + micPermissionHelp())
    }
    if (name === 'NotFoundError') throw new Error('마이크를 찾지 못했습니다. 연결된 마이크를 확인해 주세요.')
    throw new Error('마이크를 켜지 못했습니다. 마이크를 쓰는 다른 앱이나 통화를 종료한 뒤 다시 시도해 주세요.')
  }
}

export interface MeetingCapture {
  pause(): void
  resume(): void
  finish(save: (audio: Blob) => void): void
  discard(): void
}
export const interruptedMessage = (blob: Blob | null) => blob
  ? '녹음이 중단됐습니다. 남은 녹음은 자동으로 올리지 않았습니다. 화면을 닫기 전에 재생하고 내려받아 주세요.'
  : '저장할 소리가 없습니다. 마이크를 확인하고 화면을 켠 상태에서 다시 녹음해 주세요.'

// WebKit은 오디오 전용 스트림에도 video/mp4를 돌려줄 수 있다. 실제 조각의 형식을 우선한다.
function recordingType(chunks: Blob[], recorder: MediaRecorder, requested: string, apple: boolean) {
  const type = (chunks.find(c => c.type)?.type || recorder.mimeType || requested || (apple ? 'audio/mp4' : 'audio/webm'))
    .split(';')[0].trim().toLowerCase()
  return /^(video\/mp4|audio\/(x-)?m4a)$/.test(type) ? 'audio/mp4' : type.replace(/^video\/webm$/, 'audio/webm')
}

export function startMeetingCapture(stream: MediaStream, interrupted: (partial: Blob | null) => void, bitrate = 32000): MeetingCapture {
  const apple = isAppleTouch()
  const webm = ['audio/webm;codecs=opus', 'audio/webm']
  const types = apple ? ['audio/mp4', ...webm] : [...webm, 'audio/mp4', 'audio/ogg;codecs=opus']
  // isTypeSupported가 참이어도 실제 기기의 인코더 생성 또는 시작이 실패할 수 있다.
  for (const mimeType of [...types, '']) {
    let r: MediaRecorder
    try {
      if (mimeType && !MediaRecorder.isTypeSupported?.(mimeType)) continue
      r = mimeType ? new MediaRecorder(stream, apple ? { mimeType } : { mimeType, audioBitsPerSecond: bitrate }) : new MediaRecorder(stream)
    } catch { continue }

    const chunks: Blob[] = []
    let save: ((audio: Blob) => void) | undefined
    let closed = false
    let failed = false
    const detach = () => {
      closed = true
      r.onstop = r.ondataavailable = r.onerror = null
    }
    const complete = () => {
      if (closed) return
      detach()
      const audio = chunks.length ? new Blob(chunks, { type: recordingType(chunks, r, mimeType, apple) }) : null
      if (save && audio && !failed) save(audio)
      else interrupted(audio)
    }
    r.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data) }
    // 오류 뒤에도 마지막 dataavailable → stop이 올 수 있으니 조각을 먼저 버리지 않는다.
    r.onerror = () => { failed = true }
    r.onstop = complete
    try {
      if (apple) r.start()
      else r.start(10_000)
    } catch {
      detach()
      continue
    }
    return {
      pause() { if (!closed && !save && r.state === 'recording') r.pause() },
      resume() { if (!closed && !save && r.state === 'paused') r.resume() },
      finish(callback) {
        if (closed || save || r.state === 'inactive') return
        save = callback
        try { r.stop() } catch { failed = true; complete() }
      },
      discard() {
        if (closed) return
        detach()
        if (r.state !== 'inactive') r.stop()
      },
    }
  }
  throw new Error('이 브라우저에서 녹음을 시작하지 못했습니다. 인트라넷을 새로고침하고 다시 시도해 주세요.')
}
