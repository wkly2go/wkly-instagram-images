export type InstallDevice = 'ipad' | 'iphone' | 'android-tablet' | 'android' | 'pc'

/** 지금 기기: 아이패드는 맥으로 보고하므로 터치 지점 수로 구분 · 안드로이드 태블릿은 'Mobile' 낱말이 없음 */
export function installDevice(ua: string, touchPoints: number): InstallDevice {
  if (/iPad/i.test(ua) || (/Macintosh/.test(ua) && touchPoints > 1)) return 'ipad'
  if (/iPhone|iPod/i.test(ua)) return 'iphone'
  if (/Android/i.test(ua)) return /Mobile/i.test(ua) ? 'android' : 'android-tablet'
  return 'pc'
}
