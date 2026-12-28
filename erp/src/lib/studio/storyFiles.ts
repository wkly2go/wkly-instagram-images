// 팝업 기사와 함께 올리는 사진 파일: 가로로 자른 대표 사진 → 대표 사진 → 나머지 (story.ts 의 [[사진 n]] 차례와 같음)
import { toJpg } from './pictures'
import { storyPhotos, WIDE_LEAST, wideCrop, type StoryDoc } from './story'
import { storyBlobs } from './storyApi'

export async function storyFiles(api: Parameters<typeof storyBlobs>[0], d: StoryDoc): Promise<File[]> {
  const all = await storyBlobs(api, storyPhotos(d))
  return [...(d.cover ? [await wideCover(all[0], d.coverAt)] : []), ...all].map((b, i) => new File([b], `${String(i + 1).padStart(2, '0')}_${d.cover && i < 2 ? ['대표가로', '대표'][i] : '본문'}.jpg`, { type: 'image/jpeg' }))
}
async function wideCover(photo: Blob, at?: number): Promise<Blob> {
  const img = await createImageBitmap(photo), r = wideCrop(img.width, img.height, at)
  if (!r) { img.close(); throw new Error(`대표 사진이 작습니다. 가로 ${WIDE_LEAST.toLocaleString()}px이 넘는 사진으로 바꿔 주세요.`) }
  const c = document.createElement('canvas'), x = c.getContext('2d')!
  c.width = r.W; c.height = r.H; x.imageSmoothingQuality = 'high'
  x.drawImage(img, r.x, r.y, r.w, r.h, 0, 0, r.W, r.H)
  img.close()
  return toJpg(c, 0.9)
}
