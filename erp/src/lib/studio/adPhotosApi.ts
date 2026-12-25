// 광고에 써도 되는 사진 목록 (DB 20261225233000_ad_photos · 규칙 ad-creative-week/rules.ts)
import type { SupabaseClient } from '@supabase/supabase-js'
import type { Photo } from '../../../supabase/functions/ad-creative-week/rules.ts'
import { ApiError } from '../api'

export interface AdPhoto extends Photo { image_url: string }
export interface AdPhotosApi {
  adPhotos(): Promise<AdPhoto[]>
  /** 쓰기 · 쓰지 않기. 관리자만 (DB 정책도 같음) */
  setAdPhotoActive(id: string, active: boolean): Promise<void>
}

export function createSupabaseAdPhotosApi(sb: SupabaseClient): AdPhotosApi {
  return {
    async adPhotos() {
      const { data, error } = await sb.from('ad_photos').select('id,title,source,origin,image_url,width,height,has_text,active').order('created_at').order('id').limit(300)
      if (error) throw new ApiError(error.message)
      return (data ?? []) as AdPhoto[]
    },
    async setAdPhotoActive(id, active) {
      const { data, error } = await sb.from('ad_photos').update({ active }).eq('id', id).select('id')
      if (error) throw new ApiError(error.message)
      if (!data?.length) throw new ApiError('관리자만 바꿀 수 있습니다.')
    },
  }
}

export function createDemoAdPhotosApi(): AdPhotosApi {
  const pic = (tone: string) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 50"><path fill="${tone}" d="M0 0h40v50H0z"/><path fill="#fff" d="M8 20h24v22H8z"/></svg>`)}`
  const base = { origin: 'https://www.thewklyn.com/space', width: 1200, height: 1200, has_text: false, active: true }
  let list: AdPhoto[] = [
    { ...base, id: 'demo-ap1', title: '[예시] 성수 대관 공간 1층', source: '대관 공간', image_url: pic('#c4c8d0') },
    { ...base, id: 'demo-ap2', title: '[예시] 홍대 대관 공간 입구', source: '대관 공간', image_url: pic('#b3b8c2'), has_text: true },
    { ...base, id: 'demo-ap3', title: '[예시] 우리가 시공한 팝업 현장', source: '실행 프로젝트', image_url: pic('#d9dce1'), origin: 'https://www.thewklyn.com/popup-portfolio' },
    { ...base, id: 'demo-ap4', title: '[예시] 계약이 끝난 공간', source: '대관 공간', image_url: pic('#e4e6ea'), active: false },
  ]
  return {
    async adPhotos() { return structuredClone(list) },
    async setAdPhotoActive(id, active) { list = list.map(p => (p.id === id ? { ...p, active } : p)) },
  }
}
