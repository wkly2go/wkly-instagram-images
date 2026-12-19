import type { PlanGeometry, PlanItem } from '../lib/designPlan.ts'
import {solid,type Scan} from './scan.ts'
import {validImage} from './gallery.ts'
export const finishes = [
  { id:'ivory', name:'아이보리 도장 MDF', text:'PT-02 아이보리 #e2d7c4', color:'#e2d7c4', key:'도장', price:58000, rough:.48, metal:0 },
  { id:'oak', name:'오크 무늬목', text:'WD-01 오크 #bf9061', color:'#bf9061', key:'무늬목', price:92000, rough:.54, metal:0 },
  { id:'wine', name:'버건디 유광 도장', text:'PT-12 도장 #8b2437', color:'#8b2437', key:'도장', price:78000, rough:.21, metal:.08 },
  { id:'sage', name:'세이지 도장', text:'PT-06 도장 #89aa91', color:'#89aa91', key:'도장', price:62000, rough:.55, metal:0 },
  { id:'steel', name:'헤어라인 스테인리스', text:'MT-01 스테인리스 #b4b6b9', color:'#b4b6b9', key:'스테인리스', price:139000, rough:.32, metal:.85 },
  { id:'brass', name:'브러시드 황동', text:'MT-02 황동 #bc9359', color:'#bc9359', key:'황동', price:172000, rough:.34, metal:.8 },
  { id:'black', name:'차콜 무광 도장', text:'PT-05 차콜 #303236', color:'#303236', key:'도장', price:59000, rough:.72, metal:.1 },
]
export const examples = [
  {id:'arch',post:175262932,img:'1ba5eeca234c9',brand:'아무아쥬',name:'아치 조명 진열장',shape:'cabinet',w:1400,d:520,h:2380,mat:0},
  {id:'island',post:175262977,img:'986b5b9cf32d7',brand:'제로이드 × 누렁이',name:'원형 제품 좌대',shape:'round',w:620,d:620,h:940,mat:0},
  {id:'rail',post:175262958,img:'ccb492db375f7',brand:'빵빵이',name:'원형 행거 무대',shape:'round',w:1500,d:1500,h:1960,mat:2},
  {id:'shelf',post:175262950,img:'52d842bee0b22',brand:'빵빵이',name:'4단 프레임 선반',shape:'shelf',w:1350,d:450,h:1760,mat:4},
  {id:'counter',post:175262973,img:'b2a6a89851a3f',brand:'제로이드 × 누렁이',name:'체험대 카운터',shape:'counter',w:2300,d:680,h:930,mat:3},
  {id:'sign',post:175262918,img:'0eeadea30d1c3',brand:'아무아쥬',name:'스탠딩 사인',shape:'box',w:640,d:300,h:1150,mat:6},
] as const
export type Example = {id:string;post:number;img:string;brand:string;name:string;shape:import('../lib/designPlanLook').ItemShape;w:number;d:number;h:number;mat:number;scan?:Scan}
export function fromScan(scan:Scan,w:number,d:number,h:number,mat:number,name:string):Example{
 return {id:'scan',...scan.card,name,shape:scan.form==='turn'?'round':'box',w,d,h,mat,scan}
}
export type Rate = { won:number; source:string; label?:string }
export type Fixture = { scan?:Scan; model:string; material:string; rates?:Record<string,Rate> }
export const photo = (e:Example) => e.scan?(validImage(e.img)?'https://cdn.imweb.me/thumbnail/'+e.img:''):'https://cdn.imweb.me/thumbnail/20261025/'+e.img+'.jpg'
export const source = (e:Example) => e.post?'https://www.thewklyn.com/POPUP-ITEMS/?idx='+Number(e.post)+'&bmode=view':''
export const modelOf = (it:PlanItem):Example|undefined => it.fixture?.scan?fromScan(it.fixture.scan,it.w,it.d,it.h,0,it.name):examples.find(e=>e.id===it.fixture?.model)
export const materialOf = (it:PlanItem) => finishes.find(e=>e.id===it.fixture?.material) ?? finishes[0]
export function make(e:Example,id:string,x:number,y:number,mat:number=e.mat):PlanItem {
  const m=finishes[mat]
  return {id,name:e.name,shape:e.shape,rot:0,w:e.w,d:e.d,h:e.h,x,y,measure:'count',unit:'EA',spec:'',trade_code:'T15',section:'사례 집기',finish:m.text,fixture:{model:e.id,material:m.id,...(e.scan?{scan:e.scan}:{})}}
}
export function seed(blank=false):PlanGeometry {
  const corners=[[0,0],[6600,0],[6600,5000],[0,5000]]
  return {unit:'mm',height:3100,walls:blank?[]:corners.map(([x1,y1],i)=>({id:'wall'+i,x1,y1,x2:corners[(i+1)%4][0],y2:corners[(i+1)%4][1],kind:'existing',t:130})),
    openings:blank?[]:[{id:'window',wall:'wall3',kind:'window',pos:2500,width:3200,sill:150,height:2650},{id:'door',wall:'wall2',kind:'door',pos:1350,width:1050}],
    rooms:blank?[]:[{id:'r',no:'01',name:'쇼룸',floor:{mat:'TL-01 베이지 석재 타일 900각 #c6bfb4'},wall:{mat:'PT-02 아이보리 #d6d1c7'},base:{mat:'MT-05 브론즈 #826b55'},ceiling:{mat:'PT-01 화이트 #e3e1dc'}}],
    items:blank?[]:[make(examples[0],'a',2550,110),make(examples[1],'p',1550,1450,5),make(examples[3],'s',4760,110,1),make(examples[4],'c',2750,1520,1),
      ...[0,1,2].map((n):PlanItem=>({id:'lamp'+n,shape:'pendant',x:2990+n*740,y:1730,z:2020,w:315,d:315,h:190,rot:0,name:'펜던트',trade_code:'T11',spec:'',unit:'EA',measure:'count',section:'조명',finish:'MT-03 브론즈 #514233'}))]}
}
export type Line = { key:string; name:string; unit:'m2'|'m'|'EA'; qty:number; rate:Rate; amount:number; method:string }
export function takeoff(it:PlanItem):Line[]{
  const mat=materialOf(it), rows:Line[]=[], w=it.w/1000,d=it.d/1000,h=it.h/1000
  function add(key:string,name:string,unit:Line['unit'],q:number,price:number,method:string){
    const qty=Math.round(q*1000)/1000, rate=it.fixture?.rates?.[key]??{won:price,source:'예시 단가'}
    rows.push({key,name,unit,qty,rate,amount:Math.round(qty*rate.won),method})
  }
  const panel=(n:number,m:string)=>add('panel',mat.name,'m2',n,mat.price,m)
  const tube=(n:number,m:string)=>add('tube','금속 프레임','m',n,18500,m)
  const light=(n:number,m:string)=>add('strip','간접 LED','m',n,22500,m)
  const sides=(a:number,b:number)=>Math.PI*(3*(a+b)-Math.sqrt((3*a+b)*(a+3*b)))/2
  const ellipse=Math.PI*w*d/4
  switch(it.fixture?.model){
    case 'scan':{
      const scan=it.fixture.scan
      if(!scan)break
      const model=solid(scan,w,d,h)
      panel(model.area,'사진 기반 입체의 전체 표면적 · 모재 가공량 별도')
      if(scan.print)add('graphic','전면 그래픽 출력','m2',model.front,38000,'전면 삼각형 면적 합')
      break
    }
    case 'arch':{
      const r=Math.min(.45*w,.27*h),leg=h*.57-r
      panel(w*h+2*d*h*.39+2*w*d,'배면 + 하부장 양옆 + 상·하판')
      add('doors','하부장 전면','m2',w*h*.39,71000,'폭 × 높이 × 39%')
      light(2*leg+Math.PI*r+w*.92,'아치 직선 두 면 + 반원 + 하부 조명')
      break
    }
    case 'island':
      panel(sides(w,d)*h*.94+ellipse,'타원 둘레 × 본체 높이 + 상판')
      add('cap','원형 장식판','m2',ellipse*.68**2,135000,'상판 축의 68% 타원')
      break
    case 'rail':
      panel(sides(w,d)*h*.19+ellipse,'측면 띠 + 무대 상판')
      tube(2*h*.81+w*.76,'행거 기둥 2개 + 가로봉')
      break
    case 'shelf':
      panel(w*d*4,'폭 × 깊이 × 4단')
      tube(h*4+8*(w+d),'기둥 4개 + 4단 둘레')
      break
    case 'counter':
      panel((w+2*d)*h*.9+2*w*d,'전면·측면 + 상·하판')
      light(w*(.985+.92),'상부와 하부 전면 조명')
      break
    case 'sign':
      panel(w*h+w*d,'배면 + 받침판')
      tube(2*(w+h),'사각 테두리')
      add('graphic','그래픽 출력','m2',w*h,38000,'폭 × 높이 1면')
      break
  }
  if(rows.length)add('build','가공 및 조립','EA',1,it.fixture?.model==='arch'?240000:120000,'집기 1대 기준')
  return rows
}
