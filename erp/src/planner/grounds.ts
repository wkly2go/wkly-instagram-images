import {facades} from './places.ts'
import {fronts} from './frontage.ts'
import type {Floor,Pt,Front} from './geometry.ts'

export const bounds={width:[6000,28000],height:[2600,16000],depth:[3000,18000],returnDepth:[500,16000],entry:[15,85],relief:[0,450]}
export function validFront(s:Front){
 return !!s&&Object.entries(bounds).every(([key,[min,max]])=>{
   const n=s[key as keyof Front]
   return Number.isInteger(n)&&n>=min&&n<=max
 })
}
export function grounds(post:number,spec?:Front):Floor{
 const {venue,district}=facades.find(f=>f.post===post)!
 const [width,height,depth,entry,quad]=fronts[post]
 const front=spec??{width,height,depth,entry,relief:160,returnDepth:Math.min(4800,Math.round(width*.31/100)*100)}
 const {width:w,depth:d}=front
 const l=800,t=1250,r=l+w,b=t+d
 const x=l+Math.round(w*front.entry/100)
 const rect=(l:number,t:number,r:number,b:number):Pt[]=>[[l,t],[r,t],[r,b],[l,b]]
 const simulated=!quad.length
 return {id:'yard-'+post,venue,district,post,front,openAir:'yard',name:simulated?'가상 외부':'건물 앞',area:'가정 '+(w*d/1e6).toFixed(1)+' ㎡',
   width:w+1600,height:d+2400,scale:1,ceiling:0,maxH:6000,approximate:true,ref:w,
   outline:rect(l,t,r,b),entry:[x,t],doors:[[x,t,1.4]],
   blocks:[{type:'access',label:'진입 통로',poly:rect(x-700,t,x+700,b)}],
   flow:'건물 앞에서 입장 안내를 받고, 통로를 따라 실내 체험 공간으로 이동합니다.',
   notes:(simulated?'외관 사진이 없어 가상 건물로 표시합니다.':'외관 사진의 보이는 면을 입체화했습니다.')+' 크기·측면·통로는 가정값입니다. 사용 범위와 설치 조건을 확인하세요.'}
}
export const yards=facades.map(v=>grounds(v.post))
export function resizeGrounds(floors:Floor[],plans?:Record<string,Front>){
 if(!plans)return floors
 return floors.map(f=>f.front&&plans[f.id]?grounds(f.post,plans[f.id]):f)
}
export const street=(f:Floor)=>f.front&&fronts[f.post][4].length>0
export function projectPoint(q:number[],u:number,v:number){
 const [x,y,b,e,c,d,j,k]=q
 const sx=b-c,sy=e-d,tx=j-c,ty=k-d,dx=x-b+c-j,dy=y-e+d-k
 const det=sx*ty-tx*sy
 const a=(dx*ty-tx*dy)/det,h=(sx*dy-dx*sy)/det
 const den=1+a*u+h*v
 return [(x+((1+a)*b-x)*u+((1+h)*j-x)*v)/den/100,
         (y+((1+a)*e-y)*u+((1+h)*k-y)*v)/den/100]
}
