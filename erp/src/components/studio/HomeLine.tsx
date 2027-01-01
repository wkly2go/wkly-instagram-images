// 한 주 편성 아래 한 줄: 홈페이지에 올라가는 상태. 다시 올리기와 주소 적기는 '배포 상태'에서
//  (2027-01-01 대표 '상간에 홈페이를 별도로 뺄 필요가 없어' — 메뉴의 '올릴 글' 칸을 이 줄로 옮김)
import { useApp, useAsync } from '../../lib/app'
import { Link } from '../../lib/router'
import { runnerState } from '../../lib/studio/homePostApi'

const PC = { on: '올리는 PC 켜짐', 'no-ext': '올리는 PC에 확장 없음', off: '올리는 PC 꺼짐' } as const

export default function HomeLine() {
  const { api, version } = useApp()
  const { data } = useAsync(async () => { const [posts, pc] = await Promise.all([api.listHomePosts(), api.homeRunner()]); return { posts, pc } }, [api, version], null)
  if (!data) return null
  const n = (...of: string[]) => data.posts.filter(p => of.includes(p.status)).length, wait = n('승인', '올리는 중'), look = n('확인 필요', '실패'), pc = runnerState(data.pc)
  return <div className="aw-homeline"><b>홈페이지 배포</b><span>{PC[pc]}</span><span>올릴 차례 {wait}건</span>{look > 0 && <span className="aw-late">확인 필요 {look}건</span>}<Link to="/review?m=home">배포 상태 보기</Link>{pc !== 'on' && <Link to="/home-post">PC 준비하기</Link>}</div>
}
