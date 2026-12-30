import { afterEach, test } from 'node:test'
import assert from 'node:assert/strict'
import { inputPeak, isAppleTouch, meetingAudioMode, micPermissionHelp, openMeetingMic, startMeetingCapture, watchMicInput } from '../src/lib/meetingCapture.ts'

const old = ['navigator', 'MediaRecorder'].map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)] as const)
afterEach(() => {
  for (const [key, descriptor] of old) {
    if (descriptor) Object.defineProperty(globalThis, key, descriptor)
    else Reflect.deleteProperty(globalThis, key)
  }
})
const ipad = { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X) CriOS/130.0', platform: 'MacIntel', maxTouchPoints: 5 }
const stream = {} as MediaStream
function device({ apple = true, mic = async (_options: MediaStreamConstraints) => stream, fail = false } = {}) {
  const attempts: (MediaRecorderOptions | undefined)[] = []
  let last: Recorder
  class Recorder {
    static isTypeSupported() { return true }
    mimeType = ''
    state = 'inactive'
    slice?: number
    ondataavailable?: (e: { data: Blob }) => void
    onstop?: () => void
    onerror?: () => void
    constructor(_s: MediaStream, options?: MediaRecorderOptions) {
      attempts.push(options)
      if (fail && options?.mimeType === 'audio/mp4') throw Error('constructor')
      this.mimeType = options?.mimeType || ''
      last = this
    }
    start(slice?: number) {
      if (fail && this.mimeType) throw Error('start')
      this.slice = slice
      this.state = 'recording'
    }
    pause() { this.state = 'paused' }
    resume() { this.state = 'recording' }
    stop() { this.state = 'inactive' }
    chunk(body: string, type = '') { this.ondataavailable?.({ data: new Blob([body], { type }) }) }
  }
  const nav = { ...ipad, maxTouchPoints: apple ? 5 : 0, mediaDevices: { getUserMedia: mic } }
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: nav })
  Object.defineProperty(globalThis, 'MediaRecorder', { configurable: true, value: Recorder })
  return { attempts, recorder: () => last }
}

test('iPad 데스크톱 사이트와 일반 Mac을 구별하고 기본 마이크만 요청', async () => {
  assert.equal(isAppleTouch(ipad), true)
  assert.equal(isAppleTouch({ ...ipad, maxTouchPoints: 0 }), false)
  assert.equal(isAppleTouch({ ...ipad, platform: 'Win32' }), false)
  assert.equal(isAppleTouch({ ...ipad, platform: 'iPhone', userAgent: 'iPhone' }), true)
  const { attempts, recorder } = device({ mic: async opts => { assert.deepEqual(opts, { audio: true }); return stream } })
  const capture = startMeetingCapture(await openMeetingMic(), assert.fail)
  assert.deepEqual(attempts, [{ mimeType: 'audio/mp4' }])
  const r = recorder()
  assert.equal(r.slice, undefined)
  capture.pause()
  assert.equal(r.state, 'paused')
  capture.resume()
  assert.equal(r.state, 'recording')
  const results: Blob[] = []
  r.chunk('', 'audio/webm')
  r.chunk('a', 'video/mp4;codecs=mp4a.40.2')
  capture.finish(blob => results.push(blob))
  capture.finish(assert.fail)
  assert.equal(results.length, 0)
  r.chunk('b')
  r.onstop?.()
  r.onstop?.()
  assert.equal(results.length, 1)
  assert.equal(results[0].type, 'audio/mp4')
  assert.equal(await results[0].text(), 'ab')
})

test('생성 또는 시작 실패 시 기본 인코더로 재시도하고 실제 형식 사용', () => {
  const { attempts, recorder } = device({ fail: true })
  const capture = startMeetingCapture(stream, assert.fail)
  assert.deepEqual(attempts.map(a => a?.mimeType), ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', undefined])
  const saved: Blob[] = []
  capture.finish(b => saved.push(b))
  recorder().chunk('audio', 'audio/webm;codecs=opus')
  recorder().onstop?.()
  assert.equal(saved[0].type, 'audio/webm')
})

test('빈 녹음, 예기치 않은 중단, 저장 중 오류는 자동 업로드하지 않음', async () => {
  const { recorder } = device()
  const interrupted: (Blob | null)[] = []
  for (const mode of ['empty', 'interrupted', 'error', 'discard']) {
    const capture = startMeetingCapture(stream, b => interrupted.push(b))
    const r = recorder()
    if (mode !== 'interrupted') capture.finish(assert.fail)
    if (mode === 'error') r.onerror?.()
    if (mode === 'discard') capture.discard()
    r.chunk(mode === 'empty' ? '' : mode)
    r.onstop?.()
  }
  assert.deepEqual(await Promise.all(interrupted.map(b => b && b.text())), [null, 'interrupted', 'error'])
})

test('권한을 거부하면 다시 묻지 않고 마이크 설정 안내', async () => {
  let count = 0
  device({ mic: async () => { count++; throw new DOMException('denied', 'NotAllowedError') } })
  await assert.rejects(openMeetingMic, /설정.*마이크/)
  assert.equal(count, 1)
})

test('PC Meet의 WebM 비트레이트와 조각 간격 유지', () => {
  const { attempts, recorder } = device({ apple: false })
  const capture = startMeetingCapture(stream, assert.fail, 48000)
  assert.deepEqual(attempts, [{ mimeType: 'audio/webm;codecs=opus', audioBitsPerSecond: 48000 }])
  assert.equal(recorder().slice, 10000)
  capture.discard()
  assert.equal(recorder().state, 'inactive')
})

test('iPad Chrome과 Safari에는 브라우저별로 사이트 마이크 설정을 안내', () => {
  device()
  assert.match(micPermissionHelp(), /Chrome.*마이크 아이콘/)
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { ...ipad, userAgent: 'Macintosh Version/18.0 Safari/605.1.15' } })
  assert.match(micPermissionHelp(), /Safari.*웹사이트 설정.*마이크/)
})

test('입력이 끊기거나 복구될 때만 경고를 갱신하고 녹음 종료 후에는 감시 해제', () => {
  const track = Object.assign(new EventTarget(), { readyState: 'live', muted: false, enabled: true })
  const notices: boolean[] = []
  const stop = watchMicInput({ getAudioTracks: () => [track] } as unknown as MediaStream, value => notices.push(value))
  track.muted = true
  track.dispatchEvent(new Event('mute'))
  track.muted = false
  track.dispatchEvent(new Event('unmute'))
  track.readyState = 'ended'
  track.dispatchEvent(new Event('ended'))
  stop()
  track.dispatchEvent(new Event('ended'))
  assert.deepEqual(notices, [false, true, false, true])
})

test('무음과 파형의 크기를 구분한다', () => {
  assert.equal(inputPeak(new Float32Array(2048)), 0)
  assert.equal(inputPeak(new Float32Array([0, 0.01, -0.5, 0.1])), 0.5)
})

test('마이크와 재생 모드가 끝나면 이전 오디오 설정으로 복귀', () => {
  device()
  const audioSession = { type: 'auto' }
  Object.defineProperty(navigator, 'audioSession', { value: audioSession })
  const release = meetingAudioMode('play-and-record')
  assert.equal(audioSession.type, 'play-and-record')
  release?.()
  assert.equal(audioSession.type, 'auto')
  const pause = meetingAudioMode('playback')
  assert.equal(audioSession.type, 'playback')
  pause?.()
  assert.equal(audioSession.type, 'auto')
  device({ apple: false })
  assert.equal(meetingAudioMode('playback'), undefined)
})
