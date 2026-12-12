// 연속 촬영 (2026-11-29 대표 '모바일에서 사진 찍기를 할 때 여러 장을 한 번에 찍어서 저장하도록')
//  - 휴대폰 기본 카메라 입력(<input capture>)은 한 번에 한 장만 돌려준다 → 화면 안 카메라로 여러 장을 찍어 모은 뒤 한 번에 넘긴다
//  - 순수 규칙 (시험 tests/multi-camera.test.ts)
export const MAX_SHOTS = 40
const pad = (n: number) => String(n).padStart(2, '0')
/** 사진 이름: 사진_YYMMDD-HHMMSS_번호.jpg (한국 시각) */
export function shotName(ms: number, index: number): string {
  const d = new Date(ms + 9 * 3600_000)
  return `사진_${String(d.getUTCFullYear()).slice(2)}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}_${pad(index + 1)}.jpg`
}
export const canAdd = (count: number) => count < MAX_SHOTS
/** 카메라를 못 켰을 때 사람에게 보일 글 */
export function cameraErrorText(name: string | undefined): string {
  if (name === 'NotAllowedError' || name === 'SecurityError') return '카메라 사용이 허용되지 않았습니다. 브라우저 설정에서 이 사이트의 카메라를 허용하거나, 아래 기본 카메라로 찍어 주세요.'
  if (name === 'NotFoundError' || name === 'OverconstrainedError') return '쓸 수 있는 카메라를 찾지 못했습니다. 아래 기본 카메라로 찍어 주세요.'
  if (name === 'NotReadableError') return '다른 앱이 카메라를 쓰고 있습니다. 그 앱을 닫고 다시 열거나, 아래 기본 카메라로 찍어 주세요.'
  return '이 브라우저에서는 연속 촬영을 쓸 수 없습니다. 아래 기본 카메라로 찍어 주세요.'
}

/**
 * 화면 회전을 잠근 채 휴대폰을 옆으로 들고 찍으면 사진이 세로 틀에 누워 찍힘 → 중력 방향으로 얼마나 돌려야 하는지 (시계 방향 각도)
 * ax · ay = 안드로이드 devicemotion accelerationIncludingGravity (위를 향한 축이 +9.8). 세워 들었으면 0.
 */
export function holdTurn(ax: number | null | undefined, ay: number | null | undefined): 0 | 90 | 270 {
  if (typeof ax !== 'number' || typeof ay !== 'number' || !isFinite(ax) || !isFinite(ay)) return 0
  if (Math.abs(ax) < 6 || Math.abs(ax) < Math.abs(ay) * 1.5) return 0
  return ax > 0 ? 270 : 90
}
