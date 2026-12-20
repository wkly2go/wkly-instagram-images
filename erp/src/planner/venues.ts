import type {Floor,Kind,Model,Patch,Pt,Item} from './geometry.ts'
import {yards} from './grounds.ts'
import {additions} from './places.ts'
import {item} from './geometry.ts'
// Calibration frame uses the published overall dimension line, not listing area.
// Reference coordinates are converted to mm once. Blocked door swings include
// a planning allowance, not a certified egress width.
const box=(x:number,y:number,u:number,v:number):Pt[]=>[[x,y],[u,y],[u,v],[x,v]]
function floor(meta:Omit<Floor,'outline'|'blocks'|'scale'|'entry'|'doors'>,span:number,outer:Pt[],blocks:[string,Patch['type'],Pt[]][],entry:Pt):Floor{
 const scale=meta.ref/span
 const toMM=([x,y]:Pt):Pt=>[Math.round(x*scale),Math.round(y*scale)]
 const raw=meta.id==='d1'?[[830,259,1.12],[253,393,.89]]:meta.id==='a1'?[[594,550,2.2],[443,144,.85]]:[[445,580,.92]]
 const doors:Floor['doors']=raw.map(([x,y,w])=>[Math.round(x*scale),Math.round(y*scale),w])
 return {...meta,scale,doors,entry:toMM(entry),outline:outer.map(toMM),blocks:blocks.map(([label,type,p])=>({label,type,poly:p.map(toMM)}))}
}
const alley={venue:'메종앨리',district:'성수',area:'17.5평',post:175421371,notes:'타공·도색 제한과 전시 레일, 층간 이동 경로를 운영사와 확인하세요.'}
export const floors:Floor[]=[
 floor({...alley,id:'a1',name:'1층',width:1024,height:857,ref:9765,ceiling:2700,maxH:2700,image:'816cdb4b75c4f',flow:'입구에서 이용 방법을 안내하고 중앙에서 제품을 체험한 뒤 안쪽 진열대로 이동합니다.'},566,
  [[401,130],[760,253],[760,550],[471,550],[471,696],[463,696],[463,722],[195,722]],[
  ['계단','stairs',[[455,148],[630,208],[610,275],[431,218]]],['계단 입구','access',[[400,132],[456,150],[432,220],[379,203]]],
  ['주출입구','access',box(531,483,661,550)],['기둥','column',box(427,523,442,538)],['기둥','column',box(427,703,441,715)],['기둥','column',box(208,703,223,715)],['기둥','column',box(265,522,280,538)],['고정벽','column',box(702,539,760,550)]],[594,554]),
 floor({...alley,id:'a2',name:'2층',width:1008,height:900,ref:8971,ceiling:2870,maxH:2870,image:'1bdc9edd6950c',flow:'계단 도착 지점에서 오른쪽으로 이동해 상품을 비교하고 포토존에서 촬영합니다.'},548,
  [[420,136],[799,254],[799,526],[774,526],[774,615],[509,615],[509,565],[472,565],[472,580],[312,580],[312,555],[279,545]],[
  ['계단','stairs',[[482,154],[662,213],[640,287],[455,230]]],['계단 입구','access',[[421,137],[481,155],[455,230],[393,217]]],
  ['화장실','room',[[693,221],[799,254],[799,400],[693,400]]],['화장실 출입','access',box(635,326,694,398)],['출입구','access',box(414,530,475,582)]],[447,579]),
 floor({venue:'덴3355',district:'홍대',area:'약 32평',post:175521461,notes:'마당은 배치 범위에서 제외했습니다. 구간별 천장고와 사용 전력, 두 출입구의 운영 방식을 확인하세요.',id:'d1',name:'1층',width:1024,height:635,ref:14600,ceiling:2400,maxH:2030,image:'5c21f55f7465e',flow:'도로 쪽 출입구에서 안내 후 오른쪽에서 체험하고 왼쪽에서 기념품을 받은 뒤 마당 쪽으로 이동합니다.'},656,
  [[193,95],[435,95],[435,107],[583,107],[583,95],[830,95],[830,393],[566,393],[566,235],[401,235],[401,393],[193,393]],[
  ['기둥','column',box(193,95,201,102)],['기둥','column',box(821,95,830,102)],
  ['기둥','column',box(193,385,201,393)],['기둥','column',box(821,385,830,393)],
  ['기둥','column',box(427,95,435,102)],['기둥','column',box(583,95,591,102)],['기둥','column',box(566,385,575,393)],
  ['계단·화장실','room',box(401,235,566,393)],['화장실 출입','access',box(357,266,401,391)],
  ['도로 출입구','access',box(770,226,830,294)],['마당 출입구','access',box(228,339,280,393)]],[834,259]),
 ...additions,...yards
]
// Purpose-built primitives only. Brand graphics, product sculptures, original
// artwork and photographic textures are never part of the furniture meshes.
// Public post number, lead photo and caption checked against the original article.
const data:[Kind,string,string,number,string,string,number,number,number,number][]=[
 ['sign','안내 사인','입장 순서 안내',175262918,'b8649dffef02c','아무아쥬',640,350,1300,5],
 ['desk','체험 테이블','제품 테스트',175262973,'f0f6827ce63d0','제로이드 × 누렁이',1950,740,900,6],
 ['island','원형 좌대','대표 상품 전시',175262977,'8a5352cc9acfd','제로이드 × 누렁이',740,740,960,1],
 ['arch','아치 진열장','상품 전시',175262932,'82c02c05732c5','아무아쥬',1350,500,1980,1],
 ['shelf','4단 선반','제품 비교',175262950,'38f59e81eb4a7','빵빵이',1500,420,1750,4],
 ['rail','의류 행거','의류 연출',175262958,'2bf255201ac59','빵빵이',1320,990,1680,7],
 ['photo','촬영 배경','기념 촬영',175262986,'ee95a34a2725f','제로이드 × 누렁이',2100,560,1940,8],
 ['info','안내 데스크','입장 등록',175262871,'ff3bb964ae4e6','플라워노즈',1550,650,1010,9],
 ['event','이벤트 부스','기념품 수령',175262979,'852f9671fb680','제로이드 × 누렁이',1600,780,1950,8]
]
export const models:Model[]=data.map(([k,name,desc,post,img,brand,w,d,h,mat])=>({k,name,desc,post,img,brand,w,d,h,mat}))
const starter:Record<string,[number,number,number,number][]>={
 a1:[[0,501,517,0],[1,492,388,0],[2,650,403,0],[3,670,262,18],[4,341,695,0],[6,330,417,290]],
 a2:[[6,441,328,18],[2,574,378,0],[5,369,458,0],[8,601,564,0],[0,658,468,0]],
 d1:[[7,742,163,90],[1,670,315,0],[2,555,163,0],[4,313,122,0],[6,225,215,90],[8,319,319,0]]
}
export function sample(f:Floor):Item[]{
 return (starter[f.id]??[]).map(([m,x,y,angle],i)=>({...item(models[m],f.id+'-'+i,Math.round(x*f.scale),Math.round(y*f.scale)),angle}))
}

export {custom,validRoom} from './legacy.ts'
