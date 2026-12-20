import {byPost} from './editions.ts'
// Category priors and reviewed reference shapes. Dimensions are concept estimates (mm).
export const shapes={
 sculpt:'윤곽 입체',spin:'회전 대칭',rack:'선반 진열장',islandRack:'양면 진열대',desk:'수납 카운터',kiosk:'키오스크',
 plinth:'원형 좌대',glass:'원형 쇼케이스',arch:'아치 진열장',gate:'통과형 게이트',board:'자립 사인',booth:'포토 부스',cup:'트로피',tube:'튜브 용기'
}
export type Shape=keyof typeof shapes
export const guides:Record<number,[Shape,number,number,number,string,string]>={
 174952261:['rack',1680,520,2050,'#85604b','#57392e'],
 175380390:['desk',1180,760,720,'#ac7a4d','#794c34'],
 175050239:['islandRack',2520,750,1890,'#dd4333','#b12120'],
 175087224:['desk',2420,1150,940,'#d4d5d9','#4d5056'],
 175262982:['cup',810,540,1000,'#dca843','#7fb348'],
 175262968:['kiosk',620,520,1660,'#ebece2','#e9dc8e'],
 175262977:['plinth',720,720,1320,'#f7f4ec','#d5ac53'],
 175262958:['glass',1170,1170,2180,'#a52130','#918f8f'],
 175262949:['glass',1120,1120,2110,'#ae2027','#878885'],
 175262950:['islandRack',1580,1070,1850,'#d4cbbb','#595955'],
 175262994:['rack',1520,750,1720,'#f3efe4','#555552'],
 175262952:['rack',2280,580,1910,'#514e49','#292a28'],
 175262973:['islandRack',1900,810,1350,'#8dab54','#eeeede'],
 175262960:['rack',1920,680,1850,'#aaca64','#85b7d2'],
 175262962:['tube',820,480,1920,'#f6f4ed','#c6a152'],
 175262986:['booth',1530,1200,2190,'#eae5d7','#745e46'],
 175262932:['arch',1460,580,2340,'#c7b9a9','#594439'],
 175262965:['gate',2230,680,2350,'#eeeade','#43724b'],
 175262946:['board',1230,430,1470,'#eeeeea','#303634'],
 175262991:['board',490,410,1970,'#59aebe','#396277']
}
export function guideSize(post:number){
 const e=byPost.get(post)
 if(e)return {w:e.w,d:e.d,h:e.h}
 const guide=guides[post]
 return guide?{w:guide[1],d:guide[2],h:guide[3]}:undefined
}
export const structure:Record<Shape,string>={
 sculpt:'윤곽별 단면 · 대칭 뒷면 · 개구부',spin:'높이별 반경 · 중심축 · 바닥 마개',rack:'측판 · 내부 선반 · 뒷판 · 하부장',
 islandRack:'양면 선반 · 중앙 칸막이 · 네 모서리 기둥',desk:'상판 · 전면 패널 · 후면 수납장',kiosk:'경사 터치 패널 · 후면 점검문 · 통풍구',
 plinth:'원형 몸통 · 상단 받침 · 용기',glass:'투명 원통 · 내부 행거 · 상하부 프레임',arch:'아치 홈 · 간접조명 · 하부장',
 gate:'통과 공간 · 측면 기둥 · 고정 발판',board:'양면 패널 · 후면 가새 · 바닥판',booth:'내부 공간 · 측벽 · 커튼 · 지붕',
 cup:'안쪽이 빈 잔 · 손잡이 두 개 · 원형 받침',tube:'타원 몸통 · 압착 마감 · 하부 뚜껑'
}
