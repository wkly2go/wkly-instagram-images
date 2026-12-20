import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type {Item} from './geometry.ts'
import {materials} from './geometry.ts'

export type Quad=[number,number,number,number]|[number,number,number,number,number,number,number,number]
export type Kit=ReturnType<typeof fabrication>
export type Recipe=(kit:Kit)=>void

// Source landmarks in a 200 x 200 normalized photo. Inverse perspective for
// a rectangular print, including oblique shots and non-parallel edges.
export function projection(q:Quad){
 const [a,b,c,d,e,f,g,h]=q.length===4?[q[0],q[1],q[2],q[1],q[2],q[3],q[0],q[3]]:q
 const dx=c-e,dy=d-f,ex=g-e,ey=h-f,s=a-c+e-g,t=b-d+f-h
 const det=dx*ey-dy*ex
 if(Math.abs(det)<1)throw Error('인쇄면 모서리를 확인하세요.')
 const p=(s*ey-t*ex)/det,r=(t*dx-s*dy)/det
 return (u:number,v:number)=>{
   const k=200*(1+p*u+r*v)
   return [(a+((1+p)*c-a)*u+((1+r)*g-a)*v)/k,1-(b+((1+p)*d-b)*u+((1+r)*h-b)*v)/k]
 }
}
export function fabrication(g:T.Group,i:Item,photo:HTMLImageElement|undefined,detail:boolean,color:string,accent:string,joint=.54){
 const steel='#acb0b2',dark='#222326',white='#faf7ef'
 const base=i.plain?materials[i.mat].color:color,trim=i.plain?'#757a77':accent
 const cache=new Map<string,T.MeshStandardMaterial>()
 function mat(c:string){
   let m=cache.get(c)
   if(!m){
     const metal=c===steel||c==='#c49954'
     m=new T.MeshStandardMaterial({color:c,roughness:metal?.24:.45,metalness:metal?.68:.045})
     cache.set(c,m)
   }
   return m
 }
 function add(name:string,geo:T.BufferGeometry,c:string,x:number,y:number,z:number){
   const m=new T.Mesh(geo,mat(c));m.name=name;m.position.set(x,y,z)
   m.castShadow=m.receiveShadow=true;g.add(m);return m
 }
 function box(name:string,c:string,w:number,h:number,d:number,x:number,y:number,z:number,r=0){
   return add(name,r?new RoundedBoxGeometry(w,h,d,detail?3:1,r):new T.BoxGeometry(w,h,d),c,x,y,z)
 }
 function drum(name:string,c:string,w:number,h:number,d:number,x:number,y:number,z:number){
   const m=add(name,new T.CylinderGeometry(.5,.5,h,detail?64:28),c,x,y,z)
   m.scale.set(w,1,d);return m
 }
 function rim(name:string,c:string,r:number,thickness:number,x:number,y:number,z:number){
   return add(name,new T.TorusGeometry(r,thickness,detail?14:8,detail?64:32),c,x,y,z)
 }
 function orb(name:string,c:string,w:number,h:number,d:number,x:number,y:number,z:number){
   const m=add(name,new T.SphereGeometry(.5,detail?40:20,detail?24:12),c,x,y,z)
   m.scale.set(w,h,d);return m
 }
 function outline(name:string,c:string,points:number[],d:number,z:number){
   const s=new T.Shape()
   for(let k=0;k<points.length;k+=2)if(!k)s.moveTo(points[k],points[k+1]);else s.lineTo(points[k],points[k+1])
   s.closePath()
   return add(name,new T.ExtrudeGeometry(s,{depth:d,bevelEnabled:false}),c,0,0,z-d/2)
 }
 let ink:T.MeshStandardMaterial|undefined
 function print(q:Quad,w:number,h:number,x:number,y:number,z:number,arc=0,circle=false){
   if(!photo||i.plain||i.noPrint)return
   if(!ink){
     const canvas=document.createElement('canvas')
     const scale=Math.min(1,(detail?1536:768)/Math.max(photo.naturalWidth,photo.naturalHeight))
     canvas.width=Math.max(1,Math.round(photo.naturalWidth*scale));canvas.height=Math.max(1,Math.round(photo.naturalHeight*scale))
     canvas.getContext('2d')!.drawImage(photo,0,0,canvas.width,canvas.height)
     const tex=new T.CanvasTexture(canvas)
     tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8
     ink=new T.MeshStandardMaterial({map:tex,roughness:.56,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2})
   }
   const project=projection(q)
   const geo:T.BufferGeometry=circle?new T.CircleGeometry(.5,64).scale(w,h,1):new T.PlaneGeometry(w,h,arc?48:16,12)
   const {uv,position}=geo.attributes
   for(let j=0;j<uv.count;j++){
     const u=uv.getX(j),v=1-uv.getY(j)
     const [a,b]=project(u,v)
     uv.setXY(j,a,b)
     if(arc){
       const t=arc*(u-.5),r=w/2/Math.sin(arc/2)
       position.setXYZ(j,r*Math.sin(t),h*(.5-v),r*(Math.cos(t)-1))
     }
   }
   if(arc)geo.computeVertexNormals()
   const m=new T.Mesh(geo,ink)
   m.name='사례 인쇄면';m.position.set(x,y,z+.07);m.receiveShadow=true;g.add(m)
   return m
 }
 // Die-cut printed panels. Trace once, extrude a rigid edge, map the artwork
 // on the true outline. Coordinate pairs here are in the 300px reference.
 function cutout(points:number[],w:number,h:number,d:number,x:number,y:number,z:number){
   const xs=points.filter((_,j)=>j%2===0),ys=points.filter((_,j)=>j%2===1)
   const l=Math.min(...xs),t=Math.min(...ys),r=Math.max(...xs),b=Math.max(...ys)
   const shape=new T.Shape()
   const local=points.map((val,j)=>j%2?h*(.5-(val-t)/(b-t)):w*((val-l)/(r-l)-.5))
   for(let j=0;j<local.length;j+=2)if(!j)shape.moveTo(local[j],local[j+1]);else shape.lineTo(local[j],local[j+1])
   shape.closePath()
   outline('커팅 패널',base,local,d,z).position.set(x,y,z-d)
   const face=print([0,0,200,200],w,h,x,y,z)
   if(face){
     const geo=new T.ShapeGeometry(shape)
     const {position,uv}=geo.attributes
     for(let j=0;j<uv.count;j++)uv.setXY(j,(l+(.5+position.getX(j)/w)*(r-l))/300,1-(t+(.5-position.getY(j)/h)*(b-t))/300)
     face.geometry.dispose();face.geometry=geo
   }
 }
 const sides=[-1,1]
 function cabinet(h=92,d=93,w=98,x=0){
   box('걸레받이',dark,w*.94,5,d*.88,x,2.5,0)
   box('몸체',base,w,h-5,d,x,(h+5)/2,0,.8)
   box('상판',trim,w+2,3,d+4,x,h+1.5,0,.7)
   for(const s of sides){
     box('수납문',base,w*.48,h-8,2,x+s*w*.247,(h+5)/2,-d*.5-.8,.5)
     box('후면 손잡이',steel,w*.125,1.6,3,x+s*w*.093,h-9,-d*.5-2.7,.42)
     for(const u of sides)box('경첩',steel,1,5,1,x+s*w*.47,h*.5+u*h*.32,-d*.5-2)
   }
 }
 function frame(w:number,h:number,d:number,x:number,y:number,z:number,q:Quad){
   box('테두리',trim,w,h,d,x,y,z,.55)
   box('인쇄판',base,w-2,h-2,1,x,y,z+d*.5)
   print(q,w-2,h-2,x,y,z+d*.5+.5)
 }
 function feet(two=true){
   box('철제 바닥판',dark,two?92:57,2.8,98,0,1.4,0,.6)
   for(const s of two?sides:[0]){
     box('지지대',trim,3.2,72,6,s*34,38,-8,.34)
     box('보강판',steel,12,2,22,s*34,3,-8)
     for(const j of sides)drum('볼트',steel,2,1.2,3,s*34+4*j,4.3,-15)
   }
 }
 function displays(n:number,y:number,h:number,z:number,w=82){
   for(let k=0;k<n;k++){
     const x=w*((k+.5)/n-.5)
     box('진열 상품',k%2?white:trim,w/n*.72,h,17,x,y+h/2,z,.6)
     box('라벨',k%2?trim:base,w/n*.57,h*.29,1,x,y+h*.59,z+8.6)
   }
 }
 function ledge(w:number,y:number,z:number,d:number){
   box('선반',trim,w,2,d,0,y,z,.34)
   for(const s of sides)box('하부 브래킷',steel,2,4,d*.72,s*w*.36,y-2,z-d*.1)
 }
 return {detail,rim,cutout,joint,tilt:.18+(i.relief??65)*.002,box,drum,orb,print,outline,frame,feet,cabinet,displays,ledge,sides,base,trim,steel,dark,white}
}
