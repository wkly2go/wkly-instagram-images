import * as T from 'three'
import {depthAt,type Analysis,type Field} from './infer.ts'

// Resample the selected subject. Use separate horizontal runs for handles,
// window openings and legs. The vertical runs limit thickness of thin spans.
function slices(d:Field,a:Analysis,n:number){
 const [l,t,r,b]=a.box
 const inside=new Uint8Array(n*n),front=new Float32Array(n*n)
 let low=1,high=0
 for(let j=0;j<n*n;j++){
   const x=l+(r-l)*(j%n+.5)/n,y=t+(b-t)*(Math.floor(j/n)+.5)/n
   if(a.cut&&d.mask[Math.floor(y)*128+Math.floor(x)]<.465)continue
   inside[j]=1
   const v=front[j]=depthAt(d,x,y)
   low=Math.min(low,v);high=Math.max(high,v)
 }
 if(!inside.some(Boolean))inside.fill(1)
 const radius=new Float32Array(n*n).fill(1),width=new Float32Array(n)
 for(const step of [1,n])for(let k=0;k<n;k++){
   const start=step===1?k*n:k
   for(let p=0;p<n;){
     if(!inside[start+p*step]){p++;continue}
     const u=p
     while(p<n&&inside[start+p*step])p++
     const span=p-u
     if(step===1)width[k]+=span/n
     for(let m=u;m<p;m++){
       const idx=start+m*step
       const q=2*(m-u+.5)/span-1
       radius[idx]=Math.min(radius[idx],Math.sqrt((1-q*q)*span/n))
     }
   }
 }
 for(let j=0;j<n*n;j++)front[j]=(front[j]-low)/Math.max(.09,high-low)
 return {front,radius,width,inside}
}

export function volume(d:Field,a:Analysis,detail:boolean,factor:number){
 const n=detail?92:44
 const {front,radius,width,inside}=slices(d,a,n)
 if(a.shape==='spin'){
   const rings:T.Vector2[]=[new T.Vector2(0,0)]
   for(let k=0;k<n;k++){
     const row=n-1-k
     let w=0,total=0
     for(let j=Math.max(0,row-2);j<=Math.min(n-1,row+2);j++){
       const weight=3-Math.abs(j-row)
       w+=width[j]*weight;total+=weight
     }
     const middle=front[row*n+n/2]
     rings.push(new T.Vector2(Math.max(.025,w/total*.5*(1-factor*.3*(1-middle))),k/(n-1)))
   }
   rings.push(new T.Vector2(0,1))
   return new T.LatheGeometry(rings,detail?64:32)
 }
 // An implicit solid with an empty border. Front is constrained by inverse
 // depth, back by local girth and a symmetry prior, never a single rear plane.
 const w=n+2,zCount=detail?48:24,plane=w*w
 const field=new Float32Array(plane*(zCount+2)).fill(-1)
 for(let j=0;j<n*n;j++){
   if(!inside[j])continue
   const start=(1+Math.floor(j/n))*w+1+j%n
   const girth=.052+.445*radius[j]
   const near=girth*(1-.52*factor*(1-front[j]))
   const back=-girth*(1-.24*factor*(1-front[j]))
   for(let k=1;k<=zCount;k++){
     const z=(k-.5)/zCount-.5
     field[start+k*plane]=Math.min((near-z)*zCount,(z-back)*zCount,1)-.00001
   }
 }
 // Surface nets: one shared vertex per cut cell and one quad per sign-changing edge.
 const steps=[1,w,plane]
 const offsets=[0,1,w,w+1,plane,plane+1,plane+w,plane+w+1]
 const verts:number[]=[],faces:number[]=[],ids=new Int32Array(field.length)
 for(let z=0;z<=zCount;z++)for(let y=0;y<=n;y++)for(let x=0;x<=n;x++){
   const id=x+y*w+z*plane
   let flags=0
   for(let v=0;v<8;v++)if(field[id+offsets[v]]>0)flags|=1<<v
   if(!flags||flags===255)continue
   let sx=0,sy=0,sz=0,count=0
   for(let v=0;v<8;v++)for(let axis=0;axis<3;axis++){
     if(v&(1<<axis))continue
     const p=id+offsets[v],l=field[p],r=field[p+steps[axis]]
     if((l>0)===(r>0))continue
     const t=l/(l-r)
     sx+=(v&1)+(axis===0?t:0);sy+=((v>>1)&1)+(axis===1?t:0);sz+=(v>>2)+(axis===2?t:0)
     count++
   }
   const cur=ids[id]=verts.length/3
   verts.push((x+sx/count)/n,-(y+sy/count)/n,(z+sz/count)/zCount)
   for(let axis=0;axis<3;axis++){
     if((field[id]>0)===(field[id+steps[axis]]>0))continue
     const u=steps[(axis+1)%3],v=steps[(axis+2)%3]
     const a=ids[id-u],b=ids[id-u-v],c=ids[id-v]
     if(field[id]>0)faces.push(cur,c,b,cur,b,a)
     else faces.push(cur,a,b,cur,b,c)
   }
 }
 // Alternating Laplacian steps soften pixel staircases without flattening
 // thin loops or filling the openings between supports.
 const offsetsSum=new Float32Array(verts.length)
 const links=new Uint16Array(verts.length/3)
 for(const weight of [.56,-.32,.54,-.26,.5]){
   offsetsSum.fill(0);links.fill(0)
   for(let j=0;j<faces.length;j++){
     const a=faces[j],b=faces[j%3===2?j-2:j+1]
     links[a]++
     for(let k=0;k<3;k++)offsetsSum[3*a+k]+=verts[3*b+k]
   }
   for(let j=0;j<verts.length;j++){
     const count=links[Math.floor(j/3)]
     if(count)verts[j]+=weight*(offsetsSum[j]/count-verts[j])
   }
 }
 const geo=new T.BufferGeometry()
 geo.setAttribute('position',new T.Float32BufferAttribute(verts,3))
 geo.setIndex(faces);geo.computeVertexNormals()
 return geo
}
