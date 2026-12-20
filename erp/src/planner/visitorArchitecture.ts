import * as T from 'three'
import {box,mat} from './fixtures'
import {microSurface} from './finishes'

// Visual estimates from the venue photo sets. No changes to the measured plan.
export function oakWall(wall:T.Group,len:number,h:number){
 const oak=mat('#c09261',.55), joint=mat('#78583c',.75)
 const [normal,rough]=microSurface('timber',1)
 oak.normalMap=normal;oak.roughnessMap=rough;oak.normalScale.setScalar(.12)
 const c=document.createElement('canvas');c.width=512;c.height=1024
 const ctx=c.getContext('2d')!,data=ctx.createImageData(c.width,c.height)
 let seed=4711
 const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5
 const streak=Array.from({length:512},()=>rand())
 for(let y=0;y<c.height;y++)for(let x=0;x<c.width;x++){
   const u=x+7*Math.sin(.007*y+.03*x)+2*Math.sin(.015*y-.033*x)
   const n=226+streak[Math.floor(u+512)%512]*24+rand()*17+8*Math.sin(.25*u)+5*Math.sin(1.6*u)
   const p=(x+y*c.width)*4
   data.data[p]=data.data[p+1]=data.data[p+2]=n;data.data[p+3]=255
 }
 ctx.putImageData(data,0,0)
 oak.map=new T.CanvasTexture(c);oak.map.colorSpace=T.SRGBColorSpace
 const count=Math.ceil(len/.74),pitch=len/count
 box(wall,joint,len,h,.05,0,h/2,-.026)
 for(let j=0;j<count;j++){
   const x=(j+.5)*pitch-len/2
   box(wall,oak,pitch-.003,h-.021,.024,x,h/2,.01,.002)
   if(j%4===1)box(wall,mat('#e6e0cd'),.111,.07,.012,x,.31,.026)
 }
}
export function ceilingDetail(g:T.Group,x:number,z:number,h:number){
 const frame=mat('#e5e0d3'),grille=mat('#353536',.46,.12)
 box(g,frame,1.02,.11,1.02,x,h-.198,z,.015)
 box(g,grille,.88,.024,.88,x,h-.253,z,.008)
 box(g,frame,.68,.022,.68,x,h-.269,z,.01)
 for(let n=-10;n<=10;n++)box(g,grille,.58,.004,.009,x,h-.281,z+.028*n)
}
