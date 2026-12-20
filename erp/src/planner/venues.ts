import {item,type Floor,type Kind,type Model,type Pt,type Patch,type Item,type Room} from './geometry.ts'
// Original hypothetical floor plans, described in mm. No publication images,
// source drawing coordinates or site-specific architecture are used.
const box=(x:number,y:number,w:number,d:number):Pt[]=>[[x,y],[x+w,y],[x+w,y+d],[x,y+d]]
const block=(label:string,type:Patch['type'],x:number,y:number,w:number,d:number):Patch=>({label,type,poly:box(x,y,w,d)})
function template(id:string,venue:string,district:string,name:string,post:number,room:Room,notes:string,flow:string,blocks:Patch[],doors:[number,number,number][]):Floor{
 const [w,d,h]=room,scale=Math.max((w+2400)/860,(d+2600)/782)
 return {id,venue,district,name,area:(w*d/3305785).toFixed(1).replace(/\.0$/,'')+'평',post,scale,ref:w,
 width:(w+2400)/scale,height:(d+2600)/scale,ceiling:h,maxH:h,outline:box(1200,1200,w,d),
 notes,flow,blocks,doors,entry:[doors[0][0],doors[0][1]]}
}
export const floors=[
 template('a1','스튜디오 A','성수형','1층',175421371,[8500,6800,2800],
 '체험을 기다리는 줄과 촬영 대기 줄이 서로 겹치지 않도록 배치해 보세요.',
 '입구에서 체험을 안내하고 중앙에서 제품을 써 본 다음 포토존으로 이동합니다.',
 [block('계단','stairs',1200,1200,2800,1150),block('계단 앞','access',4000,1200,1020,1150),
 block('출입구','access',4450,6750,2000,1250),block('기둥','column',7600,4470,340,340)],[[5450,8000,1.8]]),
 template('a2','스튜디오 A','성수형','2층',175421371,[8500,6800,2800],
 '계단과 대기 공간을 구분하고 소품을 돌려주는 자리를 정해 보세요.',
 '소품을 고른 뒤 순서대로 촬영하고 참여 선물을 받습니다.',
 [block('계단','stairs',1200,1200,2800,1150),block('계단 앞','access',4000,1200,1100,1150),
 block('창고','room',7850,1200,1850,1650),block('창고 앞','access',7850,2850,1150,900),
 block('기둥','column',7600,4470,340,340)],[[4560,1200,1.0]]),
 template('d1','라운지 B','홍대형','1층',175521461,[13200,8000,3100],
 '상품을 고르는 사람과 수령하는 사람의 동선을 나눠 보세요.',
 '입구에서 신상품을 둘러보고 안쪽 선반에서 비교한 뒤 수령대로 이동합니다.',
 [block('준비실','room',1200,1200,2500,1900),block('준비실 앞','access',2300,3100,1400,1050),
 block('출입구','access',2500,7850,1900,1350),block('출입구','access',11300,7850,1900,1350),
 block('기둥','column',6940,5100,440,440),block('기둥','column',9980,5100,440,440)],[[3450,9200,1.7],[12250,9200,1.7]])
]
export function validRoom(room:unknown):room is Room{
 return Array.isArray(room)&&room.length===3&&room.every(Number.isInteger)&&room[0]>=3000&&room[0]<=20000&&room[1]>=3000&&room[1]<=20000&&room[2]>=2000&&room[2]<=6000
}
export function custom(room:Room):Floor{
 if(!validRoom(room))throw Error('공간의 폭과 깊이, 층고를 확인하세요.')
 const [w,d]=room,center=1200+w/2
 return template('room','내 공간','직접 입력','1층',0,room,
 '입력 치수로 만든 직사각형입니다. 출입구는 앞면 중앙으로 가정했습니다.',
 '입장 후 상품을 둘러보고 체험을 마친 뒤 출구로 이동합니다.',
 [block('출입구','access',center-700,d+100,1400,1100)],[[center,d+1200,1.3]])
}
const catalogue:[Kind,string,string,number,number,number,number,number][]=[
 ['sign','안내 사인','입장 순서 안내',175262918,640,350,1300,5],
 ['desk','체험 테이블','제품 테스트',175262973,1950,740,900,0],
 ['island','원형 좌대','대표 상품 전시',175262977,740,740,960,2],
 ['arch','아치 진열장','상품 전시',175262932,1350,500,1980,3],
 ['shelf','4단 선반','제품 비교',175262950,1500,420,1750,0],
 ['rail','의류 행거','의류 연출',175262958,1320,990,1680,4],
 ['photo','촬영 배경','기념 촬영',175262986,2100,560,1940,2],
 ['info','안내 데스크','입장 등록',175262871,1550,650,1010,1],
 ['event','이벤트 부스','기념품 수령',175262979,1600,780,1950,3]
]
export const models:Model[]=catalogue.map(([k,name,desc,post,w,d,h,mat])=>({k,name,desc,post,w,d,h,mat}))
const starter:Record<string,[number,number,number,number][]>={
 a1:[[0,3570,6790,0],[1,5360,4600,0],[6,7900,2090,0],[2,2680,3900,0],[3,1980,5700,90],[4,8620,7350,0]],
 a2:[[5,2850,3800,0],[6,6220,2040,0],[8,7950,6710,0],[2,5570,4770,0],[0,5200,3050,0]],
 d1:[[2,4500,5820,0],[4,8060,2030,0],[7,12400,5500,270],[1,5650,3560,0],[6,12240,2140,0],[8,8890,8170,0]],
 room:[]
}
export function sample(f:Floor):Item[]{
 return starter[f.id].map(([m,x,y,angle],i)=>({...item(models[m],f.id+'-'+i,x,y),angle}))
}
