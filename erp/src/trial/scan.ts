import type {Card} from './gallery.ts'
export type Form='relief'|'turn'|'panel'|'box'
export type Crop=[number,number,number,number]
export type Vision={pixels:ImageData;mask:Uint8Array;z:Uint8Array;ai:boolean}
export type Scan={card:Card;form:Form;edges:number[];z:string;tint:string;print?:string;ai:boolean;crop:Crop}
export const NX=24,NY=48,TW=120,TH=144
export const forms:Record<Form,string>={relief:'윤곽 + 깊이',turn:'회전체',panel:'윤곽 판재',box:'직육면체'}
export const clamp=(n:number,a=0,b=1)=>Math.min(b,Math.max(a,n))
const median=(a:number[])=>a.sort((a,b)=>a-b)[Math.floor(a.length/2)]??0
const code=(data:Uint8Array)=>btoa(String.fromCharCode(...data))
export function fallback(pixels:ImageData):Vision{
 const {width:w,height:h,data}=pixels,mask=new Uint8Array(w*h),z=new Uint8Array(w*h)
 for(let y=0;y<h;y++){
   const l=y*w*4,r=l+(w-1)*4
   for(let x=0;x<w;x++){
    const i=y*w+x,p=i*4
    const delta=(j:number)=>Math.hypot(data[p]-data[j],data[p+1]-data[j+1],data[p+2]-data[j+2])
    mask[i]=clamp(Math.min(delta(l),delta(r))*2+Math.sin(x/w*Math.PI)*74,0,255)
    z[i]=160
   }
 }
 return {pixels,mask,z,ai:false}
}
// Largest central foreground component. A user crop restricts the search area, never invents a scale.
export function analyze(v:Vision,card:Card,crop:Crop=[0,0,1,1],threshold=112,force=false){
 const {pixels:{width:w,height:h,data},mask,z}=v
 const x0=clamp(Math.floor(crop[0]*w),0,w-2),y0=clamp(Math.floor(crop[1]*h),0,h-2)
 const x1=clamp(Math.ceil(crop[2]*w),x0+2,w),y1=clamp(Math.ceil(crop[3]*h),y0+2,h)
 const ids=new Int32Array(w*h),q=new Int32Array(w*h)
 let label=0,best=0,score=0
 if(!force)for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
   const k=y*w+x
   if(ids[k]||mask[k]<threshold)continue
   label++;q[0]=k;ids[k]=label
   let n=1,points=0
   for(let i=0;i<n;i++){
     const j=q[i],u=j%w,t=Math.floor(j/w)
     points+=.28+Math.sin((u-x0)/(x1-x0)*Math.PI)*Math.sin((t-y0)/(y1-y0)*Math.PI)
     const visit=(a:number)=>{if(!ids[a]&&mask[a]>=threshold){ids[a]=label;q[n++]=a}}
     if(u>x0)visit(j-1);if(u+1<x1)visit(j+1);if(t>y0)visit(j-w);if(t+1<y1)visit(j+w)
   }
   if(points>score){score=points;best=label}
 }
 const weak=score<.027*(x1-x0)*(y1-y0)
 const left=new Array<number>(h).fill(w),right=new Array<number>(h).fill(-1)
 let minX=w,maxX=0,minY=h,maxY=0
 for(let y=y0;y<y1;y++)for(let x=x0;x<x1;x++){
   if(!weak&&ids[y*w+x]!==best)continue
   left[y]=Math.min(left[y],x);right[y]=Math.max(right[y],x)
   minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)
 }
 const W=Math.max(1,maxX-minX),H=Math.max(1,maxY-minY),edges:number[]=[],widths:number[]=[]
 const d=new Uint8Array((NX+1)*(NY+1)),tones=[[] as number[],[] as number[],[] as number[]]
 const smooth=(arr:number[],i:number)=>median(arr.slice(Math.max(minY,i-2),Math.min(maxY+1,i+3)))
 for(let j=0;j<=NY;j++){
   const y=Math.round(minY+j*H/NY)
   const a=clamp((smooth(left,y)-minX)/W,0,.985),b=clamp((smooth(right,y)-minX)/W,a+.015,1)
   edges.push(Math.round(a*1000),Math.round(b*1000));widths.push(b-a)
   for(let i=0;i<=NX;i++){
     const x=clamp(Math.round(minX+(a+(b-a)*clamp(i/NX,.035,.965))*W),0,w-1)
     const p=y*w+x;d[j*(NX+1)+i]=z[p]
     for(let c=0;c<3;c++)tones[c].push(data[p*4+c])
   }
 }
 const a=Math.min(...edges.filter((_,i)=>!(i%2))),b=Math.max(...edges.filter((_,i)=>i%2))
 for(let i=0;i<edges.length;i++)edges[i]=Math.round(1000*(edges[i]-a)/Math.max(1,b-a))
 const sorted=d.slice().sort(),lo=sorted[60],hi=sorted[sorted.length-60]
 const norm=new Uint8Array(d.length)
 for(let j=0;j<=NY;j++)for(let i=0;i<=NX;i++){
    const sample=(x:number,y:number)=>d[clamp(y,0,NY)*(NX+1)+clamp(x,0,NX)]
    const val=(sample(i,j)*4+sample(i-1,j)+sample(i+1,j)+sample(i,j+1)+sample(i,j-1))/8
    norm[j*(NX+1)+i]=Math.round(clamp((val-lo)/Math.max(24,hi-lo))*255)
 }
 const tint='#'+tones.map(t=>Math.round(median(t)).toString(16).padStart(2,'0')).join('')
 const profile=median(widths),ratio=H/W
 const form:Form=card.group.includes('사인')?'panel':card.post===175262977?'turn':ratio>1.25&&profile>.78&&profile<.96&&card.group==='VMD'?'turn':'relief'
 const depth=clamp(.26+(hi-lo)*.003,.22,.82)
 const bounds:Crop=[minX/w,minY/h,(maxX+1)/w,(maxY+1)/h]
 const scan:Scan={card,edges,z:code(norm),ai:v.ai,form,tint,crop:bounds}
 return {scan,ratio,depth,weak:weak&&!force}
}
export function texture(v:Vision,scan:Scan){
 const [u,t,r,b]=scan.crop,{width:w,height:h,data}=v.pixels
 const packed=new Uint8Array(TW*TH*2)
 for(let j=0;j<TH;j++)for(let i=0;i<TW;i++){
   const p=4*(Math.floor((t+(b-t)*(j+.5)/TH)*h)*w+Math.floor((u+(r-u)*(i+.5)/TW)*w))
   const c=(data[p]>>3)<<11|(data[p+1]>>2)<<5|(data[p+2]>>3)
   const k=(j*TW+i)*2;packed[k]=c>>8;packed[k+1]=c&255
 }
 return code(packed)
}
export function tintPixels(s:string){
 const v=atob(s),out=new Uint8ClampedArray(TW*TH*4)
 for(let i=0;i<TW*TH;i++){
  const c=v.charCodeAt(i*2)*256+v.charCodeAt(i*2+1)
  out[i*4]=(c>>11)*255/31;out[i*4+1]=((c>>5)&63)*255/63;out[i*4+2]=(c&31)*255/31;out[i*4+3]=255
 }
 return out
}
export function dimensions(ratio:number,width:number,depth:number,form:Form){
 const w=clamp(Math.round(width),50,20000)
 return {w,h:clamp(Math.round(ratio*w),30,20000),d:clamp(Math.round(w*(form==='turn'?1:form==='panel'?.045:depth)),10,20000)}
}
// Closed solid from the row silhouettes. Coordinates are shared by plan, mesh and takeoff.
export function solid(s:Scan,w:number,d:number,h:number){
 const z=atob(s.z),stride=NX+1,half=stride*(NY+1)
 const positions:number[]=[],uv:number[]=[],faces:number[]=[],rim:number[]=[]
 const round=s.form==='turn',box=s.form==='box'
 const diameter=Math.max(1,...Array.from({length:NY+1},(_,j)=>s.edges[2*j+1]-s.edges[2*j]))
 let max=1
 for(let j=0;j<=NY;j++){
  const a=box?0:s.edges[2*j]/1000,b=box?1:s.edges[j*2+1]/1000
  const radius=(s.edges[2*j+1]-s.edges[2*j])/diameter
  for(let i=0;i<=NX;i++){
   const t=i/NX,ang=Math.PI*(t-.5)
   const u=round?.5+.5*Math.sin(ang)*radius:a+t*(b-a)
   const depth=round?.5+Math.cos(ang)*radius*.5:s.form==='relief'?.47+.53*z.charCodeAt(j*stride+i)/255:1
   positions.push((u-.5)*w,(1-j/NY)*h,depth);max=Math.max(max,depth)
   uv.push(round?a+(.5+Math.sin(ang)*.5)*(b-a):u,1-j/NY)
  }
 }
 const high=Math.max(...positions.filter((_,i)=>i%3===2))
 for(let i=0;i<half;i++){
   const xyz=i*3,v=positions[xyz+2];positions[xyz+2]=(v/(round?max:high)-.5)*d
   positions.push(positions[xyz],positions[xyz+1],round?-positions[xyz+2]:-.5*d)
   uv.push(uv[i*2],uv[i*2+1])
 }
 for(let j=0;j<NY;j++)for(let i=0;i<NX;i++){
   const k=j*stride+i
   faces.push(k,k+stride,k+1,k+1,k+stride,k+stride+1)
 }
 const count=faces.length
 for(let i=0;i<count;i+=3)faces.push(faces[i]+half,faces[i+2]+half,faces[i+1]+half)
 for(let i=0;i<NX;i++)rim.push(i)
 for(let j=0;j<NY;j++)rim.push(j*stride+NX)
 for(let i=NX;i>0;i--)rim.push(NY*stride+i)
 for(let j=NY;j>0;j--)rim.push(j*stride)
 for(let i=0;i<rim.length;i++){
   const a=rim[i],b=rim[(i+1)%rim.length]
   faces.push(a,b,a+half,a+half,b,b+half)
 }
 let area=0,front=0
 for(let i=0;i<faces.length;i+=3){
   const p=positions,a=faces[i]*3,b=faces[i+1]*3,c=faces[i+2]*3
   const x=p[b]-p[a],y=p[b+1]-p[a+1],t=p[b+2]-p[a+2],u=p[c]-p[a],v=p[c+1]-p[a+1],r=p[c+2]-p[a+2]
   const tri=Math.hypot(y*r-v*t,t*u-r*x,x*v-u*y)*.5
   area+=tri;if(i<count)front+=tri
 }
 return {positions,uv,faces,count,area,front}
}
export function footprintXY(s:Scan,w:number,d:number){
 if(s.form==='turn')return Array.from({length:64},(_,i)=>[w*(1+Math.cos(Math.PI*i/32))/2,d*(1+Math.sin(Math.PI*i/32))/2])
 if(s.form!=='relief')return [[0,0],[w,0],[w,d],[0,d]]
 const {positions}=solid(s,w,d,1),outline:number[][]=[[0,0],[w,0]]
 for(let i=NX;i>=0;i--){
   const x=w*i/NX
   let depth=0
   for(let j=0;j<=NY;j++){
     const offset=j*(NX+1)*3,a=positions[offset]+w/2,b=positions[offset+NX*3]+w/2
     if(x<a-.001||x>b+.001)continue
     const f=clamp((x-a)/Math.max(.00001,b-a))*NX,k=Math.floor(f),r=f-k
     const p=offset+k*3
     depth=Math.max(depth,positions[p+2]*(1-r)+positions[Math.min(p+3,offset+NX*3)+2]*r+d/2)
   }
   outline.push([x,depth])
 }
 return outline
}
