// 연속 촬영 화면 (2026-11-29): 화면 안 카메라로 여러 장을 찍어 모은 뒤 '저장'을 누르면 한 번에 넘김.
// 카메라를 못 켜면 기본 카메라(한 장씩)로 넘어가는 단추를 보여 준다. 찍은 사진은 넘기기 전까지 이 화면 메모리에만 있다.
import { useEffect, useRef, useState } from 'react'
import { Camera, Check, Trash2, X } from 'lucide-react'
import { MAX_SHOTS, cameraErrorText, canAdd, holdTurn, shotName } from '../lib/multiCamera'

interface Shot { file: File; url: string }

export default function MultiCamera({ onDone, onCancel, onNative, doneLabel = '저장' }: { onDone: (files: File[]) => void; onCancel: () => void; onNative: () => void; doneLabel?: string }) {
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState('')
  const [shots, setShots] = useState<Shot[]>([])
  const [busy, setBusy] = useState(false)
  const [res, setRes] = useState('')            // 마지막으로 찍힌 사진 크기 (화질 확인용)
  const shotsRef = useRef<Shot[]>([])
  shotsRef.current = shots

  useEffect(() => {
    let alive = true
    void (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw Object.assign(new Error('none'), { name: 'Unsupported' })
        const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } } })
        if (!alive) { s.getTracks().forEach(t => t.stop()); return }
        // 화질: 카메라가 낼 수 있는 가장 큰 해상도로 올리고(기기마다 다름) 초점 · 노출은 계속 맞추게 함
        const track = s.getVideoTracks()[0]
        try {
          const cap = (track.getCapabilities?.() ?? {}) as { width?: { max?: number }; height?: { max?: number }; focusMode?: string[]; exposureMode?: string[]; whiteBalanceMode?: string[] }
          const adv: Record<string, unknown> = {}
          if (cap.focusMode?.includes('continuous')) adv.focusMode = 'continuous'
          if (cap.exposureMode?.includes('continuous')) adv.exposureMode = 'continuous'
          if (cap.whiteBalanceMode?.includes('continuous')) adv.whiteBalanceMode = 'continuous'
          await track.applyConstraints({ ...(cap.width?.max && cap.height?.max ? { width: { ideal: cap.width.max }, height: { ideal: cap.height.max } } : {}), ...(Object.keys(adv).length ? { advanced: [adv as MediaTrackConstraintSet] } : {}) })
        } catch { /* 못 올려도 처음 받은 해상도로 찍음 */ }
        stream.current = s
        if (video.current) { video.current.srcObject = s; await video.current.play().catch(() => {}) }
        setReady(true)
      } catch (e) {
        if (alive) setError(cameraErrorText((e as { name?: string })?.name))
      }
    })()
    return () => {
      alive = false
      stream.current?.getTracks().forEach(t => t.stop())
      stream.current = null
      shotsRef.current.forEach(s => URL.revokeObjectURL(s.url))
    }
  }, [])

  // 휴대폰을 어느 쪽으로 들었는지 (중력 방향)
  const grav = useRef<{ x: number | null; y: number | null }>({ x: null, y: null })
  useEffect(() => {
    const on = (e: DeviceMotionEvent) => { grav.current = { x: e.accelerationIncludingGravity?.x ?? null, y: e.accelerationIncludingGravity?.y ?? null } }
    window.addEventListener('devicemotion', on)
    return () => window.removeEventListener('devicemotion', on)
  }, [])

  const shoot = async () => {
    const v = video.current
    if (!v || !ready || busy || !canAdd(shots.length)) return
    setBusy(true)
    try {
      let blob: Blob | null = null
      const track = stream.current?.getVideoTracks()[0]
      type Shooter = { takePhoto: (o?: { imageWidth?: number; imageHeight?: number }) => Promise<Blob>; getPhotoCapabilities?: () => Promise<{ imageWidth?: { max?: number }; imageHeight?: { max?: number } }> }
      const IC = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => Shooter }).ImageCapture
      if (track && IC) {                                                             // 안드로이드 크롬: 영상 화면이 아니라 사진 센서 전체 해상도
        const ic = new IC(track)
        const pc = await ic.getPhotoCapabilities?.().catch(() => null)
        const big = pc?.imageWidth?.max && pc?.imageHeight?.max ? { imageWidth: pc.imageWidth.max, imageHeight: pc.imageHeight.max } : undefined
        blob = await ic.takePhoto(big).catch(() => ic.takePhoto().catch(() => null))
      }
      if (!blob) {
        const c = document.createElement('canvas')
        c.width = v.videoWidth; c.height = v.videoHeight
        const g = c.getContext('2d')
        if (g) { g.imageSmoothingQuality = 'high'; g.drawImage(v, 0, 0, c.width, c.height) }
        blob = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.97))
      }
      // 화면 회전을 잠그고 옆으로 들고 찍은 사진(세로 틀에 누운 사진)은 저장 전에 바로 세움 — 안드로이드만 (2026-12-12)
      const turn = /Android/i.test(navigator.userAgent) && window.innerHeight > window.innerWidth ? holdTurn(grav.current.x, grav.current.y) : 0
      if (blob && turn) {
        const bmp = await createImageBitmap(blob).catch(() => null)
        if (bmp && bmp.height > bmp.width) {
          const c = document.createElement('canvas')
          c.width = bmp.height; c.height = bmp.width
          const g = c.getContext('2d')
          if (g) {
            g.translate(c.width / 2, c.height / 2)
            g.rotate((turn * Math.PI) / 180)
            g.drawImage(bmp, -bmp.width / 2, -bmp.height / 2)
            const turned = await new Promise<Blob | null>(r => c.toBlob(r, 'image/jpeg', 0.97))
            if (turned) blob = turned
          }
        }
        bmp?.close()
      }
      if (blob) {
        const now = Date.now()
        const file = new File([blob], shotName(now, shots.length), { type: 'image/jpeg', lastModified: now })
        void createImageBitmap(blob).then(b => { setRes(`${b.width}×${b.height}`); b.close() }).catch(() => {})
        setShots(list => [...list, { file, url: URL.createObjectURL(file) }])
        if (navigator.vibrate) navigator.vibrate(20)
      }
    } finally {
      setBusy(false)
    }
  }
  const drop = (i: number) => setShots(list => { URL.revokeObjectURL(list[i].url); return list.filter((_, k) => k !== i) })
  const full = !canAdd(shots.length)

  return (
    <div className="mcam" role="dialog" aria-label="연속 촬영" aria-modal="true">
      <div className="mcam-top">
        <button type="button" className="btn btn-outline btn-sm" onClick={onCancel}><X size={14} /> 닫기</button>
        <span className="mcam-count" role="status">{shots.length}장{full ? ` · 한 번에 ${MAX_SHOTS}장까지` : ''}{res ? <small className="mcam-res"> · {res}</small> : null}</span>
        <button type="button" className="btn btn-primary btn-sm" disabled={!shots.length} onClick={() => onDone(shots.map(s => s.file))}><Check size={14} /> {shots.length ? `${shots.length}장 ${doneLabel}` : doneLabel}</button>
      </div>
      <div className="mcam-view">
        {error
          ? <div className="mcam-msg"><p role="alert">{error}</p><button type="button" className="btn btn-primary" onClick={onNative}><Camera size={16} /> 기본 카메라로 찍기</button></div>
          : <video ref={video} playsInline muted autoPlay aria-label="카메라 화면" />}
        {!error && !ready && <div className="mcam-msg"><p>카메라를 켜는 중…</p></div>}
      </div>
      {shots.length > 0 && <div className="mcam-strip" aria-label="찍은 사진">
        {shots.map((s, i) => <span key={s.url} className="mcam-thumb"><img src={s.url} alt={`${i + 1}번째 사진`} /><button type="button" title="이 사진 빼기" aria-label={`${i + 1}번째 사진 빼기`} onClick={() => drop(i)}><Trash2 size={12} /></button></span>)}
      </div>}
      {!error && <div className="mcam-bar">
        <button type="button" className="mcam-shutter" onClick={() => void shoot()} disabled={!ready || busy || full} title="사진 찍기" aria-label="사진 찍기"><span /></button>
      </div>}
    </div>
  )
}
