/** 사진 파일을 가운데 기준 정사각형으로 잘라 size px JPEG data URL 로 줄임 (프로필 사진용) */
export async function squareThumb(file: File, size = 256, quality = 0.85): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('사진 파일만 올릴 수 있습니다.')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('사진을 읽지 못했습니다. JPG·PNG 파일인지 확인하세요.'))
      el.src = url
    })
    const side = Math.min(img.naturalWidth, img.naturalHeight)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = size
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('이 브라우저에서는 사진을 줄일 수 없습니다.')
    ctx.fillStyle = '#ffffff' // 투명 PNG 바탕
    ctx.fillRect(0, 0, size, size)
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size)
    return canvas.toDataURL('image/jpeg', quality)
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** 그림 전체를 자르지 않고 size px 안에 줄임 — 투명 바탕은 그대로 (투표 화면의 캐릭터 그림) */
export async function fitImage(file: File, size = 480, maxChars = 390000): Promise<string> {
  if (!file.type.startsWith('image/')) throw new Error('사진 파일만 올릴 수 있습니다.')
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode().catch(() => { throw new Error('사진을 읽지 못했습니다. JPG·PNG 파일인지 확인하세요.') })
    for (const px of [size, 320, 200]) {
      const k = Math.min(1, px / Math.max(img.naturalWidth, img.naturalHeight, 1))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(img.naturalWidth * k))
      canvas.height = Math.max(1, Math.round(img.naturalHeight * k))
      canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
      // 사파리는 webp 로 못 만들어 png 로 돌려줌 — 크면 더 줄여서 다시
      const out = canvas.toDataURL('image/webp', 0.86)
      if (out.length <= maxChars) return out
    }
    throw new Error('그림이 너무 큽니다. 더 작은 파일로 올려 주세요.')
  } finally {
    URL.revokeObjectURL(url)
  }
}
