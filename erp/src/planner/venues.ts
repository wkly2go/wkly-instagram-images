import type {Floor,Kind,Model,Patch,Pt,Item} from './geometry.ts'
import {item} from './geometry.ts'
// Calibration frame uses the published overall dimension line, not listing area.
// Reference coordinates are converted to mm once. Blocked door swings include
// a planning allowance, not a certified egress width.
const box=(x:number,y:number,u:number,v:number):Pt[]=>[[x,y],[u,y],[u,v],[x,v]]
function floor(meta:Omit<Floor,'outline'|'blocks'|'scale'|'entry'>,span:number,outer:Pt[],blocks:[string,Patch['type'],Pt[]][],entry:Pt):Floor{
 const scale=meta.ref/span
 const toMM=([x,y]:Pt):Pt=>[Math.round(x*scale),Math.round(y*scale)]
 return {...meta,scale,entry:toMM(entry),outline:outer.map(toMM),blocks:blocks.map(([label,type,p])=>({label,type,poly:p.map(toMM)}))}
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
  ['화장실','room',box(693,212,799,400)],['화장실 출입','access',box(635,326,694,398)],['출입구','access',box(414,530,475,582)]],[447,579]),
 floor({venue:'덴3355',district:'홍대',area:'약 32평',post:175521461,notes:'마당은 배치 범위에서 제외했습니다. 구간별 천장고와 사용 전력, 두 출입구의 운영 방식을 확인하세요.',id:'d1',name:'1층',width:1024,height:635,ref:14600,ceiling:2400,maxH:2030,image:'5c21f55f7465e',flow:'도로 쪽 출입구에서 안내 후 오른쪽에서 체험하고 왼쪽에서 기념품을 받은 뒤 마당 쪽으로 이동합니다.'},656,
  [[193,95],[435,95],[435,107],[583,107],[583,95],[830,95],[830,393],[566,393],[566,235],[401,235],[401,393],[193,393]],[
  ['계단·화장실','room',box(401,235,566,396)],['화장실 출입','access',box(357,266,401,391)],
  ['도로 출입구','access',box(770,226,830,294)],['마당 출입구','access',box(228,339,280,393)]],[834,259])
]
// Purpose-built primitives only. Brand graphics, product sculptures, original
// artwork and photographic textures are never part of the furniture meshes.
const data:[Kind,string,string,number,string,number,number,number,number][]=[
 ['sign','안내 사인','입장 순서 안내',175262918,'0eeadea30d1c3',640,350,1300,5],
 ['desk','체험 테이블','제품 테스트',175262973,'b2a6a89851a3f',1950,740,900,0],
 ['island','원형 좌대','대표 상품 전시',175262977,'986b5b9cf32d7',740,740,960,2],
 ['arch','아치 진열장','상품 전시',175262932,'1ba5eeca234c9',1350,500,1980,3],
 ['shelf','4단 선반','제품 비교',175262950,'52d842bee0b22',1500,420,1750,0],
 ['rail','의류 행거','의류 연출',175262958,'ccb492db375f7',1320,990,1680,4],
 ['photo','촬영 배경','기념 촬영',175262986,'c8c3ec9e3ea7a',2100,560,1940,2],
 ['info','안내 데스크','입장 등록',175262871,'10fc7a7552fed',1550,650,1010,1],
 ['event','이벤트 부스','기념품 수령',175262979,'cdb572234855e',1600,780,1950,3]
]
export const models:Model[]=data.map(([k,name,desc,post,img,w,d,h,mat])=>({k,name,desc,post,img,w,d,h,mat}))
const starter:Record<string,[number,number,number,number][]>={
 a1:[[0,501,517,0],[1,492,388,0],[2,650,403,0],[3,670,262,18],[4,341,695,0],[6,330,417,290]],
 a2:[[6,441,328,18],[2,574,378,0],[5,369,458,0],[8,601,564,0],[0,658,468,0]],
 d1:[[7,742,163,90],[1,670,315,0],[2,555,163,0],[4,313,122,0],[6,225,215,90],[8,319,319,0]]
}
export function sample(f:Floor):Item[]{
 return starter[f.id].map(([m,x,y,angle],i)=>({...item(models[m],f.id+'-'+i,Math.round(x*f.scale),Math.round(y*f.scale)),angle}))
}
