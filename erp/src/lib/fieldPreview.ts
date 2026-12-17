// Small JPEG previews of field photos · videos (2026-12-12). Made in the browser, kept in the private bucket
// 'field-previews' under the Drive file id, so lists open at once instead of downloading 4~5MB originals.
export const PREVIEW_PX = 640

async function draw(src: ImageBitmap | HTMLVideoElement, w: number, h: number, px: number): Promise<Blob | null> {
  if (!w || !h) return null
  const k = Math.min(1, px / Math.max(w, h))
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w * k))
  c.height = Math.max(1, Math.round(h * k))
  c.getContext('2d')?.drawImage(src, 0, 0, c.width, c.height)
  return new Promise<Blob | null>(res => c.toBlob(res, 'image/jpeg', 0.8))
}

/** photo → small JPEG (follows the EXIF turn). null when the browser cannot read it (HEIC on Chrome etc.) */
export async function smallJpeg(blob: Blob, px = PREVIEW_PX): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' })
    const out = await draw(bmp, bmp.width, bmp.height, px)
    bmp.close()
    return out
  } catch {
    return null
  }
}

/** video file → one early frame as a small JPEG. null when the browser cannot play it */
export function videoFrame(file: Blob, px = PREVIEW_PX): Promise<Blob | null> {
  return new Promise(done => {
    const url = URL.createObjectURL(file)
    const v = document.createElement('video')
    let over = false
    const end = (b: Blob | null) => {
      if (over) return
      over = true
      clearTimeout(t)
      URL.revokeObjectURL(url)
      done(b)
    }
    const t = setTimeout(() => end(null), 8000)
    v.muted = true
    v.playsInline = true
    v.preload = 'auto'
    v.onerror = () => end(null)
    v.onloadeddata = () => {
      try {
        v.currentTime = Math.min(0.5, (v.duration || 1) / 2)
      } catch {
        end(null)
      }
    }
    v.onseeked = () => void draw(v, v.videoWidth, v.videoHeight, px).then(end, () => end(null))
    v.src = url
  })
}

export const previewOf = (file: Blob & { type: string }) => (file.type.startsWith('video/') ? videoFrame(file) : smallJpeg(file))
