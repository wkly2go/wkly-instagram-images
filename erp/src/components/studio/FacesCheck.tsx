// 방문객 얼굴 확인 (2026-12-30): AI 가 얼굴을 다시 보지 않은 릴스는 사람이 영상을 보고 눌러야 배포된다. 서버(DB reel_faces_open)도 다시 확인하니 미리 눌러 두지 말 것
import { FACES } from '../../lib/reelPublish'

export function FacesCheck({ checked, disabled, onChange }: { checked: boolean; disabled: boolean; onChange: (on: boolean) => void }) {
  return <label className="rp-faces"><input type="checkbox" checked={checked} disabled={disabled} onChange={e => onChange(e.target.checked)} /> <span>{FACES}</span></label>
}
