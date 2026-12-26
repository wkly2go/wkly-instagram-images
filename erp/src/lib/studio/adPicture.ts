// 광고 소재 이미지 (2026-12-25): 인스타그램 1080×1350 은 사진 1080 + 아래 밝은 칸에 글 두 줄과 로고, 검색광고는 사진을 정사각으로만
import type { AdBatchItem } from './adBatchApi'
import { FAMILY, loadClassic } from './brush'

async function load(src: string, open = false) { const im = new Image(); if (open) im.crossOrigin = 'anonymous'; im.src = src; await im.decode(); return im }

export async function adPicture(i: AdBatchItem): Promise<Blob> {
  if (!i.photo) throw new Error('사진이 없습니다.')
  const insta = i.channel === 'instagram'
  const [photo, logo] = await Promise.all([load(i.photo.image_url, true), insta ? load('/wkly-logo-black.svg') : null, insta ? loadClassic() : null])
  const side = Math.min(photo.naturalWidth, photo.naturalHeight), size = insta ? 1080 : Math.min(side, 1200)
  const c = document.createElement('canvas'), x = c.getContext('2d')!
  c.width = size; c.height = insta ? 1350 : size
  x.fillStyle = '#ffffff'; x.fillRect(0, 0, c.width, c.height)
  x.imageSmoothingQuality = 'high'
  x.drawImage(photo, (photo.naturalWidth - side) / 2, (photo.naturalHeight - side) / 2, side, side, 0, 0, size, size)
  if (insta && logo) {
    x.fillStyle = '#111111'; x.textBaseline = 'middle'
    // 두 줄을 같은 크기로. 로고 자리(오른쪽 200px)를 비우고 폭에 맞춤
    let px = 68
    const font = () => { x.font = `700 ${px}px ${FAMILY.noto}` }
    font()
    while (px > 44 && Math.max(...i.lines.map(l => x.measureText(l).width)) > 750) { px -= 2; font() }
    i.lines.forEach((l, n) => x.fillText(l, 60, 1215 + (n - (i.lines.length - 1) / 2) * px * 1.35))
    x.drawImage(logo, 860, 1190, 160, 50)
  }
  return new Promise((ok, no) => c.toBlob(b => (b ? ok(b) : no(new Error('이미지를 만들지 못했습니다.'))), 'image/jpeg', 0.92))
}
