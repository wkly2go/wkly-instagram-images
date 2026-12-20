import {loadFront} from './outside'
import {itemKey} from './geometry'
import {loadPhotos} from './surfaces'
import {footprint,materials,numbers,venueUrl,type Item,type Floor,type Project} from './geometry'
import type {manifest,Studio} from './service'
type Page={src:string;links:{url:string;x:number;y:number;w:number;h:number}[]}
type Row=ReturnType<typeof manifest>[number]
const W=1680,H=1188,ink='#143e34',mute='#50675f',pale='#edf2eb',lime='#cced85',light='#fafbf8'
const pad=(n:number)=>String(n).padStart(2,'0')
function page(title:string,n:number,section:string){
 const canvas=document.createElement('canvas')
 canvas.width=W;canvas.height=H
 const c=canvas.getContext('2d')!
 const links:Page['links']=[]
 function rect(x:number,y:number,w:number,h:number,color:string,r=0){
  c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill()
 }
 function text(s:string,x:number,y:number,sz=26,color=ink,bold=500,max=1500){
   c.fillStyle=color;c.font=bold+' '+sz+'px -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif'
   c.fillText(s,x,y,max)
 }
 function body(s:string,x:number,y:number,w:number,lines=4){
  c.font='500 32px -apple-system,BlinkMacSystemFont,"Apple SD Gothic Neo","Malgun Gothic",sans-serif'
  let row='',k=0
  for(const ch of (s.trim().replace(/\s+/g,' ')||'세부 내용 협의 예정')+'\n'){
    if(ch==='\n'||c.measureText(row+ch).width>w){
      text(row+(k===lines-1&&ch!=='\n'?'…':''),x,y+47*k,32,ink,500,w)
      row='';k++;if(k===lines)break
    }
    if(ch!=='\n')row+=ch
  }
 }
 function link(label:string,url:string,x:number,y:number,w:number){
   text(label+' ↗',x,y,23,'#1b705d',600,w)
   links.push({url,x,y:y-29,w,h:42})
 }
 rect(0,0,W,H,'white');rect(70,54,22,22,ink,4);text('THE WKLY',108,76,28,ink,850)
 text('POP-UP  /  '+section,330,76,22,mute,600)
 text('체험 기획안     '+pad(n),1380,76,23,mute,600,225)
 rect(70,106,1540,2,'#dae3dc')
 text(title,70,1133,22,mute,600,550)
 text('기획용 배치입니다. 실제 치수와 설치 조건은 현장에서 확인하세요.',730,1133,22,mute,500,880)
 return {c,text,rect,body,link,done:():Page=>({src:canvas.toDataURL('image/jpeg',.955),links})}
}
// The plan grid uses the validated footprint in millimetres.
function grid(p:ReturnType<typeof page>,f:Floor,items:Item[]){
 const {c,rect,text}=p,x=74,y=253,w=745,h=613
 rect(x,y,w,h,pale,22)
 const ax=f.outline.map(v=>v[0]),ay=f.outline.map(v=>v[1])
 const left=Math.min(...ax),top=Math.min(...ay),width=Math.max(...ax)-left,height=Math.max(...ay)-top
 const s=Math.min((w-76)/width,(h-79)/height),ox=x+(w-width*s)/2,oy=y+(h-height*s)/2
 function polygon(vertices:Floor['outline']){
   c.beginPath()
   vertices.forEach(([u,v],i)=>{
     const x=ox+(u-left)*s,y=oy+(v-top)*s
     if(i===0)c.moveTo(x,y);else c.lineTo(x,y)
   })
   c.closePath()
 }
 c.save();polygon(f.outline);c.fillStyle='#ffffff';c.fill();c.clip()
 for(let k=0;k<=width;k+=1000)rect(ox+k*s,oy,1.5,height*s,'#d1ded4')
 for(let k=0;k<=height;k+=1000)rect(ox,oy+k*s,width*s,1.5,'#d1ded4')
 c.restore()
 for(const b of f.blocks){
  polygon(b.poly);c.fillStyle=b.type==='access'?'#ffcd91':'#bcc7c0';c.fill()
  const xs=b.poly.map(([u])=>ox+(u-left)*s),ys=b.poly.map(([,v])=>oy+(v-top)*s)
  const x=Math.min(...xs),y=Math.min(...ys),w=Math.max(...xs)-x,h=Math.max(...ys)-y
  if(w>30&&h>19&&b.type!=='column'){
    c.textAlign='center';text(b.type==='access'?'출입':b.label,x+w/2,y+h/2+6,16,ink,600,w-5);c.textAlign='left'
  }
 }
 polygon(f.outline);c.strokeStyle=ink;c.lineJoin='round';c.lineWidth=3;c.stroke()
 for(const [j,i] of items.entries()){
   c.beginPath();footprint(i).forEach(([u,v],k)=>{
     const a=ox+(u-left)*s,b=oy+(v-top)*s
     if(k===0)c.moveTo(a,b);else c.lineTo(a,b)
   });c.closePath();c.fillStyle=materials[i.mat].color;c.fill();c.strokeStyle=ink;c.lineWidth=1.8;c.stroke()
   const px=ox+(i.x-left)*s,py=oy+(i.y-top)*s
   c.fillStyle=ink;c.beginPath();c.arc(px,py,15,0,Math.PI*2);c.fill()
   c.textAlign='center';text(String(j+1),px,py+7,19,'white',700);c.textAlign='left'
 }
 if(f.front){
   rect(ox,oy-7,width*s,8,ink)
   c.textAlign='center';text('건물 정면',x+w/2,oy-15,18,ink,600);text('도로 방향',x+w/2,oy+height*s+26,18,ink,600);c.textAlign='left'
 }
 rect(x+26,y+h-23,s,3,ink);text('1 m',x+32+s,y+h-15,18)
}
export async function makePages(studio:Studio,project:Project,manifest:Row[],captures:(f:Floor)=>string[]=()=>[]){
 const pages:Page[]=[],title=project.title.trim()||'팝업 기획안'
 const find=(id:string)=>studio.floors.find(f=>f.id===id)!
 const first=find(manifest[0].id),total=manifest.reduce((s,r)=>s+project.blocks[r.id].length,0)
 const a=page(title,1,'CONCEPT')
 a.rect(70,140,1540,310,ink,22);a.text('BRAND EXPERIENCE     /     POP-UP PLAN',122,209,24,lime,720)
 a.text(title,122,325,76,'white',750,1410)
 a.text(first.district+'   ·   '+first.venue+'      /      '+manifest.map(r=>find(r.id).name).join(' + ')+'      /      집기 '+total+'개',122,399,31,'#eff5e9',550)
 a.text('01    기획 목적',76,525,29,ink,720);a.body(project.intent,78,584,1465,4)
 const flow=manifest.length>1&&manifest.some(r=>find(r.id).flow===project.flow)
   ?manifest.map(r=>find(r.id).name+' '+find(r.id).flow).join('  '):project.flow
 a.text('02    방문 동선과 운영',76,793,29,ink,720);a.body(flow,78,852,1465,4)
 if(first.image||first.front)a.link('공간 원문 및 자료',venueUrl(first),76,1067,265)
 a.text((manifest.some(r=>find(r.id).front)?'외부 공간은 기획용 추정치':first.image?'더위클리 공간 도면 기준':'직접 설정 또는 이전 예시 평면')+'    /    집기 규격은 계획값    /    대관 및 제작 견적 별도',505,1067,23,mute,500,1100)
 pages.push(a.done())
 let renderer:typeof import('./scene')|undefined
 if(studio.features.three)try{renderer=await import('./scene')}catch{}
 for(const row of manifest){
   const f=find(row.id),items=project.blocks[f.id]
   const p=page(title,pages.length+1,'LAYOUT')
   p.text(f.venue+'   /   '+f.name+' 배치 제안',74,192,46,ink,770,990)
   p.text(f.area+'    ·    계획 집기 '+items.length+'개',1165,189,28,mute,600,440)
   grid(p,f,items)
   p.rect(849,253,754,613,'#f3f4f0',20)
   let ok=false
   if(renderer&&(items.length||f.openAir)){
     await loadFront(f)
     await loadPhotos(items)
     const canvas=document.createElement('canvas');canvas.width=1508;canvas.height=1226
     let view:ReturnType<typeof renderer.mount>|undefined
     try{
       view=renderer.mount(canvas,f,()=>({choose:()=>{},move:()=>{},done:()=>{}}),true)
       view.update(items,'')
       p.c.drawImage(canvas,849,253,754,613);ok=true
     }catch{ /* A device without WebGL still gets a numbered schedule. */ }
     finally{view?.dispose()}
   }
   if(!ok)p.text(items.length?'이 기기에서는 3D 미리보기를 만들 수 없습니다.':'이 층에 배치한 집기가 없습니다.',902,557,27,mute,500,640)
   p.text('2D   /   '+(f.approximate?'추정 폭 '+numbers(f.ref):f.image?'기준선 '+numbers(f.ref):numbers(f.ref)+' × '+numbers(f.outline[2][1]-f.outline[0][1]))+' mm',76,925,29,ink,730)
   p.text(f.front?'3D   /   외관 높이 '+numbers(f.front.height)+' mm · 건물 깊이 '+numbers(f.front.returnDepth)+' mm':'3D   /   집기 구성',855,925,29,ink,730)
   p.text(f.front?'앞 공간 깊이 '+numbers(f.front.depth)+' mm   ·   주황색은 진입 통로입니다. 외부 치수는 가정값입니다.':'번호는 집기표와 연결됩니다. 주황색은 출입 구역, 회색은 고정 시설입니다.',76,992,25,mute,500,1480)
   p.text(f.customPhoto?'사용자가 선택한 사진을 정면에 적용했습니다. 측면과 깊이는 기획용 가정값입니다.':f.notes,76,1049,26,ink,570,1490)
   pages.push(p.done())
   for(let i=0;i<row.quantities.length;i+=9){
     const b=page(title,pages.length+1,'ITEM LIST')
     b.text(f.venue+'   /   '+f.name+' 집기표',75,192,45,ink,750)
     b.text('단위 mm    ·    폭 × 깊이 × 높이',1160,185,25,mute,520,440)
     b.rect(70,234,1540,64,ink,10)
     const cols=[91,361,655,1080,1330,1450]
     ;['도면 번호','아이템','규격','마감','수량','참조'].forEach((t,j)=>b.text(t,cols[j],276,24,'white',600))
     row.quantities.slice(i,i+9).forEach((q,j)=>{
       const y=350+j*78
       if(j%2===0)b.rect(70,y-49,1540,76,light)
       const ids=items.flatMap((t,n)=>itemKey(t)===q.key?[n+1]:[])
       const ranges:string[]=[]
       for(let k=0;k<ids.length;k++){const a=ids[k];while(k+1<ids.length&&ids[k]+1===ids[k+1])k++;ranges.push(a===ids[k]?String(a):a+'–'+ids[k])}
       if(ranges.join(', ').length>19){
         const m=Math.ceil(ranges.length/2)
         b.text(ranges.slice(0,m).join(', '),cols[0],y-12,19,ink,500,250);b.text(ranges.slice(m).join(', '),cols[0],y+12,19,ink,500,250)
       }else b.text(ranges.join(', '),cols[0],y,24,ink,600,250)
       b.text(q.name,cols[1],y-10,25,ink,650,275)
       b.text(q.post?studio.library.find(m=>m.post===q.post)!.brand+' 사례':'기기 사진',cols[1],y+17,19,mute,500,270)
       b.text(q.spec,cols[2],y,26,ink,500,405)
       b.text(q.mat,cols[3],y,25,ink,500,235);b.text(String(q.count),cols[4],y,27,ink,700)
       if(q.post)b.link('사례 사진','https://www.thewklyn.com/POPUP-ITEMS/?bmode=view&idx='+q.post,cols[5],y,127)
     })
     b.text('사례 사진은 더위클리 원문으로 연결됩니다. 모형과 치수는 기획용 추정값이며 공개 전 사진 사용 권한을 확인하세요.',76,1057,23,mute,500,1510)
     pages.push(b.done())
   }
 }
 let included=false
 for(const row of manifest)for(const [n,src] of captures(find(row.id)).entries()){
   if(!src||(n===1&&included))continue
   if(n===1)included=true
   const img=new Image();img.src=src;await img.decode()
   const s=page(title,pages.length+1,['RENDER','FACADE','ON SITE'][n])
   const f=find(row.id)
   s.text(f.venue+'   /   '+(n===2?f.name+' 현장 사진 합성 시안':n?'외관 · 광고 시안':f.name+' 공간 렌더링'),74,193,43,ink,740)
   const ratio=Math.min(1520/img.width,800/img.height),w=img.width*ratio,h=img.height*ratio
   s.c.drawImage(img,(1680-w)/2,635-h/2,w,h)
   s.text(n===2?'현장 사진과 배치용 3D 모형을 조합한 시안입니다. 사진 위 크기와 위치는 시각적으로 맞췄습니다.':n?'기획 검토용 합성 이미지입니다. 설치 가능 여부와 사용 권한은 별도로 확인하세요.':'사진을 참고해 구성한 3D 시안입니다. 실제 마감, 형태, 조명 조건은 다를 수 있습니다.',76,1075,22,mute)
   pages.push(s.done())
 }
 return pages
}
// A4 landscape, one JPEG canvas per sheet with link annotations. Text is
// rasterised on the originating device so Korean system fonts are not redistributed.
export function pdf(pages:Page[]){
 const encoder=new TextEncoder(),parts:BlobPart[]=[],offsets:number[]=[]
 let bytes=0
 function push(t:string|Uint8Array){
   const chunk=typeof t==='string'?encoder.encode(t):t
   parts.push(chunk as BlobPart);bytes+=chunk.byteLength
 }
 function obj(id:number){offsets[id]=bytes;push(id+' 0 obj\n')}
 const end=()=>push('\nendobj\n')
 push('%PDF-1.4\n%WKLY\n')
 obj(1);push('<< /Type /Catalog /Pages 2 0 R >>');end()
 obj(2);push('<< /Type /Pages /Count '+pages.length+' /Kids ['+pages.map((_,i)=>(3+3*i)+' 0 R').join(' ')+'] >>');end()
 for(const [i,p] of pages.entries()){
   const base=3+i*3
   const links=p.links.filter(l=>/^https:\/\/www\.thewklyn\.com\/(space|POPUP-ITEMS)\/\?bmode=view&idx=\d+$/.test(l.url)).map(l=>{
     const pos=[l.x*842/W,595-(l.y+l.h)*595/H,(l.x+l.w)*842/W,595-l.y*595/H].map(n=>n.toFixed(2)).join(' ')
     return '<< /Subtype /Link /Rect ['+pos+'] /Border [0 0 0] /A << /S /URI /URI ('+l.url+') >> >>'
   }).join(' ')
   obj(base);push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Annots ['+links+'] /Resources << /XObject << /Sheet '+(base+1)+' 0 R >> >> /Contents '+(base+2)+' 0 R >>');end()
   const bin=atob(p.src.split(',')[1]),data=new Uint8Array(bin.length)
   for(let j=0;j<data.length;j++)data[j]=bin.charCodeAt(j)
   obj(base+1);push('<< /Type /XObject /Subtype /Image /Width '+W+' /Height '+H+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+data.byteLength+' >>\nstream\n')
   push(data);push('\nendstream');end()
   const op='q 842 0 0 595 0 0 cm /Sheet Do Q\n'
   obj(base+2);push('<< /Length '+op.length+' >>\nstream\n'+op+'endstream');end()
 }
 const ptr=bytes
 push('xref\n0 '+offsets.length+'\n0000000000 65535 f \n')
 for(let j=1;j<offsets.length;j++)push(String(offsets[j]).padStart(10,'0')+' 00000 n \n')
 push('trailer\n<< /Size '+offsets.length+' /Root 1 0 R >>\nstartxref\n'+ptr+'\n%%EOF\n')
 return new Blob(parts,{type:'application/pdf'})
}
