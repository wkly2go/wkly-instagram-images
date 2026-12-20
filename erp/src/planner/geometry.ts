import {shapes,type Shape} from './shape.ts'
export type Pt=[number,number]
export type Patch={label:string;poly:Pt[];type:'access'|'column'|'stairs'|'room'}
// Raster width and height use source pixels. All vertices and furniture use mm.
export type Front={width:number;height:number;depth:number;entry:number;returnDepth:number;relief:number}
export type Floor={
 openAir?:'yard'|'roof'|'garden'|'terrace';front?:Front
 // Only present while composing a proposal. Never part of persisted floor data.
 backdrop?:string;customPhoto?:boolean
 approximate?:boolean;assumedHeight?:boolean;file?:string;image?:string;id:string;venue:string;district:string;name:string;area:string;post:number
 width:number;height:number;scale:number;ceiling:number;maxH:number;ref:number
 doors:[number,number,number][];outline:Pt[];blocks:Patch[];notes:string;entry:Pt;flow:string
}
export type Kind='sign'|'desk'|'island'|'arch'|'shelf'|'rail'|'photo'|'info'|'event'|`case-${number}`
export type Crop=[number,number,number,number]
export type Item={noPrint?:boolean;form?:Shape;round?:boolean;crop?:Crop;relief?:number;plain?:boolean;id:string;k:Kind;x:number;y:number;w:number;d:number;h:number;angle:number;mat:number}
export type Model={img:string;photo?:string;brand:string;k:Kind;name:string;desc:string;post:number;w:number;d:number;h:number;mat:number}
export const materials=[
 {name:'버치 합판',color:'#d9ad76'},{name:'아이보리',color:'#f2e8d7'},{name:'세이지',color:'#80ac94'},
 {name:'코랄',color:'#df7952'},{name:'스틸',color:'#8496ac'},{name:'차콜',color:'#3f474b'},
 {name:'라임 도장',color:'#91be5b'},{name:'레드 도장',color:'#b82721'},{name:'딥 그린',color:'#135741'},{name:'미스트 블루',color:'#acbfce'}
]
export const numbers=(n:number)=>n.toLocaleString('ko-KR')
export const size=(i:Item|Model)=>[i.w,i.d,i.h].map(numbers).join(' × ')
export function item(m:Model,id:string,x:number,y:number):Item{
 return {id,k:m.k,w:m.w,d:m.d,h:m.h,mat:m.mat,x,y,angle:0}
}
export const radians=(a:number)=>a*Math.PI/180
export function footprint(i:Item,expand=0):Pt[]{
 const a=radians(i.angle),c=Math.cos(a),s=Math.sin(a)
 const rx=i.w/2+expand,ry=i.d/2+expand
 const shape:Pt[]=i.k==='island'||i.k==='rail'?Array.from({length:32},(_,j)=>[Math.cos(j*Math.PI/16)*rx,Math.sin(j*Math.PI/16)*ry]):[[-rx,-ry],[rx,-ry],[rx,ry],[-rx,ry]]
 return shape.map(([x,y])=>[i.x+x*c-y*s,i.y+x*s+y*c])
}
export const edges=(poly:Pt[])=>poly.map((p,i)=>[p,poly[(i+1)%poly.length]] as [Pt,Pt])
function area(a:Pt,b:Pt,c:Pt){return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])}
function crosses([a,b]:[Pt,Pt],[c,d]:[Pt,Pt]){
 return area(a,b,c)*area(a,b,d)<0&&area(c,d,a)*area(c,d,b)<0
}
export function inside(poly:Pt[],[x,y]:Pt){
 let state=false
 for(const [[a,b],[c,d]] of edges(poly)){
   if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)state=!state
 }
 return state
}
function overlap(a:Pt[],b:Pt[]){
 const ap=edges(a),bp=edges(b)
 return a.some(v=>inside(b,v))||b.some(v=>inside(a,v))||ap.some(e=>bp.some(f=>crosses(e,f)))
}
export function check(f:Floor,i:Item,items:Item[]){
 const p=footprint(i,1),out=edges(f.outline)
 if(i.h>f.maxH)return f.openAir?'기획 높이 초과':'층고 초과'
 if(p.some(v=>!inside(f.outline,v))||edges(p).some(e=>out.some(b=>crosses(e,b))))return '벽 또는 사용 구역 밖'
 for(const b of f.blocks)if(overlap(p,b.poly))return b.label+' 간섭'
 for(const other of items)if(i.id!==other.id&&overlap(p,footprint(other)))return '다른 집기와 겹침'
 return ''
}
export function findSpot(f:Floor,i:Item,items:Item[]):Item|null{
 const points:Pt[]=[]
 const xs=f.outline.map(v=>v[0]),ys=f.outline.map(v=>v[1])
 const right=Math.max(...xs),bottom=Math.max(...ys)
 const step=Math.max(260,Math.floor(Math.max(right-Math.min(...xs),bottom-Math.min(...ys))/140))
 for(let y=Math.min(...ys)+55;y<bottom;y+=step)for(let x=Math.min(...xs)+55;x<right;x+=step)
   if(inside(f.outline,[x,y]))points.push([x,y])
 const distance=([x,y]:Pt)=>(x-i.x)**2+(y-i.y)**2
 points.sort((a,b)=>distance(a)-distance(b))
 for(const [x,y] of points){
   const next={...i,x,y}
   if(!check(f,next,items))return next
 }
 return null
}
function validSurface(i:Item){
 if(i.noPrint!==undefined&&(!i.k.startsWith("case-")||typeof i.noPrint!=="boolean"))return false
 if(i.form!==undefined&&(!i.k.startsWith('case-')||typeof i.form!=='string'||!Object.hasOwn(shapes,i.form)))return false
 const c=i.crop
 if(c===undefined&&i.round===undefined&&i.relief===undefined&&i.plain===undefined)return true
 return i.k.startsWith('case-')&&(i.round===undefined||typeof i.round==='boolean')&&(i.plain===undefined||typeof i.plain==='boolean')&&
  (i.relief===undefined||Number.isInteger(i.relief)&&i.relief>=0&&i.relief<=100)&&
  (c===undefined||Array.isArray(c)&&c.length===4&&c.every(n=>Number.isInteger(n)&&n>=0&&n<=128)&&c[2]-c[0]>=8&&c[3]-c[1]>=8)
}
export const permittedItem=(i:Item,types:Model[])=>!!i&&typeof i.id==='string'&&/^[a-z0-9-]{1,45}$/i.test(i.id)&&types.some(m=>m.k===i.k)&&validSurface(i)&&
 [i.w,i.d,i.h].every(n=>Number.isInteger(n)&&n>=100&&n<=6000)&&
 [i.x,i.y].every(n=>Number.isFinite(n)&&n>=0&&n<=300000)&&Number.isInteger(i.angle)&&i.angle>=0&&i.angle<360&&Number.isInteger(i.mat)&&!!materials[i.mat]
export type Room=[number,number,number]
export type Project={fronts?:Record<string,Front>;layout?:'wkly-real-1';room?:Room;floor:string;title:string;intent:string;flow:string;blocks:Record<string,Item[]>;revision:1}
export const venueUrl=(f:Floor)=>'https://www.thewklyn.com/space/'+(f.post?'?bmode=view&idx='+f.post:'')
export const caseUrl=(m:Model)=>'https://www.thewklyn.com/POPUP-ITEMS/?bmode=view&idx='+m.post
export const finishName=(i:Item)=>i.k.startsWith('case-')?(i.form?shapes[i.form]:'입체 추정')+' · '+(i.plain?materials[i.mat].name:'자동 마감'):materials[i.mat].name
export const itemKey=(i:Item)=>[i.k,i.mat,size(i),i.crop?.join(','),i.relief,i.round,!!i.plain,!!i.noPrint,i.form].join('|')
export function summary(items:Item[],models:Model[]){
 const rows=new Map<string,{key:string;name:string;count:number;mat:string;spec:string;post:number}>()
 for(const i of items){
  const m=models.find(m=>m.k===i.k)!
  const key=itemKey(i)
  const row=rows.get(key)??{key,name:m.name,count:0,mat:finishName(i),spec:size(i),post:m.post}
  row.count++;rows.set(key,row)
 }
 return Array.from(rows.values())
}
