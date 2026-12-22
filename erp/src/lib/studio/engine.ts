// @ts-nocheck
// 콘텐츠 제작실 그림 (2026-12-22 대표 '편집실을 인트라넷에 만드는걸로 해') — 맥 편집실의 확정 디자인(여섯 시리즈)을 그대로 옮긴 Canvas 코드.
//  - 단위는 540 폭(완성본 1080 의 절반). 디자인을 고칠 때는 맥 편집실 design.js 의 atelier 와 같이 고칠 것.
//  - 여기는 그림만: 자료 모양 · 저장 · 화면은 lib/studio/model.ts · studioApi.ts · pages/Studio.tsx. 제작실을 열 때만 불러옴(첫 화면 묶음에 넣지 말 것).
let x,imgs={},adjust={},D
const BRAND_TEXT=[[{"x":43,"y":673,"w":272,"sz":30,"col":"#111015","weight":900,"align":"center","bg":[37,651,285,44,"#ffa900"]},{"x":40,"y":739,"w":93,"sz":21,"col":"#ffffff","weight":800,"align":"center","bg":[37,718,98,43,"#8737f4"]},{"x":147,"y":739,"w":182,"sz":21,"col":"#ffffff","weight":800,"align":"center","bg":[141,718,194,43,"#111015"]}],[{"x":58,"y":657,"w":389,"sz":36,"col":"#111015","weight":900,"align":"left","bg":[42,622,422,68,"#fffdf6"]},{"x":58,"y":715,"w":390,"sz":22,"col":"#ffffff","weight":800,"align":"left","bg":[42,690,422,51,"#111015"]}],[{"x":58,"y":657,"w":389,"sz":36,"col":"#111015","weight":900,"align":"left","bg":[42,622,422,68,"#fffdf6"]},{"x":58,"y":715,"w":390,"sz":22,"col":"#ffffff","weight":800,"align":"left","bg":[42,690,422,51,"#111015"]}],[{"x":58,"y":657,"w":389,"sz":36,"col":"#111015","weight":900,"align":"left","bg":[42,622,422,68,"#fffdf6"]},{"x":58,"y":715,"w":390,"sz":22,"col":"#ffffff","weight":800,"align":"left","bg":[42,690,422,51,"#111015"]}],[{"x":58,"y":657,"w":389,"sz":36,"col":"#111015","weight":900,"align":"left","bg":[42,622,422,68,"#fffdf6"]},{"x":58,"y":715,"w":390,"sz":22,"col":"#ffffff","weight":800,"align":"left","bg":[42,690,422,51,"#111015"]}],[{"x":43,"y":673,"w":272,"sz":25,"col":"#111015","weight":900,"align":"center","bg":[37,651,285,44,"#ffa900"]},{"x":43,"y":740,"w":243,"sz":20,"col":"#fffa00","weight":800,"align":"center","bg":[37,718,252,43,"#111015"]}]]
function blank(a,b,w,h){box(a,b,w,h,'#d3d5da');t('사진',a+w/2,b+h/2,Math.min(30,w/5),w-8,'#6b6f78',700,'center')}
const K='#101012',W='#fff',Y='#fff600'
const num=n=>('0'+n).slice(-2)
function save(fn){x.save();fn();x.restore()}
function box(a,b,w,h,c,s=null,l=2){if(c){x.fillStyle=c;x.fillRect(a,b,w,h)}if(s){x.lineWidth=l;x.strokeStyle=s;x.strokeRect(a,b,w,h)}}
function line(a,b,h,k,c=K,l=1.4){x.beginPath();x.moveTo(a,b);x.lineTo(h,k);x.lineWidth=l;x.strokeStyle=c;x.stroke()}
function rot(a,b,r,fn){save(()=>{x.translate(a,b);x.rotate(r);fn()})}
function font(sz,wt=800,sp=-.034){x.font=wt+' '+sz+"px 'Pretendard Studio'";x.letterSpacing=(sz*sp)+'px';x.textAlign='left';x.textBaseline='alphabetic'}
function t(s,a,b,sz,w=500,col=K,wt=800,align='left',sp=-.034){
 s=String(s||'').replaceAll('\n',' ')
 font(sz,wt,sp);let m=x.measureText(s);let z=Math.min(1,w/(m.width+.5))
 save(()=>{x.translate(a,b);x.scale(z,Math.max(.73,z));x.fillStyle=col;x.textAlign=align;x.fillText(s,0,(m.actualBoundingBoxAscent-m.actualBoundingBoxDescent)/2)})
}
function logo(a,b,w,c=K){let f=imgs.black,h=w*189/590;if(c===K)x.drawImage(f,12,100,590,189,a,b,w,h)
 else{let q=document.createElement('canvas');q.width=590;q.height=189;let v=q.getContext('2d');v.drawImage(f,12,100,590,189,0,0,590,189);v.globalCompositeOperation='source-in';v.fillStyle=c;v.fillRect(0,0,590,189);x.drawImage(q,a,b,w,h)}}
function cursor(a,b,r){rot(a,b,r,()=>{let poly=new Path2D('M 0 0 L 1 36 L 10 28 L 18 44 L 27 40 L 19 24 L 31 23 Z');x.translate(-3,4);x.fillStyle=K;x.fill(poly);x.translate(3,-4);x.lineWidth=2.4;x.strokeStyle=K;x.fillStyle=W;x.fill(poly);x.stroke(poly)})}
const ice='#a4f2fd',pop='#ff4426',blue='#2547ef',mint='#1d6660'
const sl=t=>t*Math.PI/180
function ink(c,s,l=2){if(c){x.fillStyle=c;x.fill()}if(s){x.strokeStyle=s;x.lineWidth=l;x.stroke()}}
function rect(a,b,w,h,c,s=null,l=2,r=0){x.beginPath();x.roundRect(a,b,w,h,r);ink(c,s,l)}
function ell(a,b,w,h,c,s,l=2,r=0){x.beginPath();x.ellipse(a,b,w,h,r,0,Math.PI*2);ink(c,s,l)}
function circ(a,b,r,c,s,l){ell(a,b,r,r,c,s,l)}
function poly(q,c,s,l=2,shut=true){x.beginPath();x.moveTo(q[0],q[1]);for(let i=2;i<q.length;i+=2)x.lineTo(q[i],q[i+1]);if(shut)x.closePath();ink(c,s,l)}
function path(s,c,st,l=2){let p=new Path2D(s);if(c){x.fillStyle=c;x.fill(p)}if(st){x.strokeStyle=st;x.lineWidth=l;x.stroke(p)}}
function fade(a,b,w,h,c1,c2){let g=x.createLinearGradient(a,b,a,b+h);g.addColorStop(0,c1);g.addColorStop(1,c2);box(a,b,w,h,g)}
function clipPhoto(id,a,b,w,h,r=0,zoom=1,px=.5,py=.5){
 let im=imgs[id];if(!im)return blank(a,b,w,h);let v=adjust[id]||[zoom,px,py],s=Math.max(w/im.width,h/im.height)*v[0]
 save(()=>{x.beginPath();x.roundRect(a,b,w,h,r);x.clip();x.drawImage(im,a+(w-im.width*s)*v[1],b+(h-im.height*s)*v[2],im.width*s,im.height*s)})
}
function newCanvas(h=720,alpha=false){
 let c=document.createElement('canvas');c.width=1080;c.height=h*2;x=c.getContext('2d',{alpha});x.scale(2,2);x.lineJoin='round';x.lineCap='round';x.imageSmoothingQuality='high';return c
}
function sticker(s){
 let patterns={I:'11111 00100 00100 00100 00100 00100 11111',N:'10001 11001 11001 10101 10011 10011 10001',T:'11111 00100 00100 00100 00100 00100 00100',E:'11111 10000 10000 11110 10000 10000 11111',R:'11110 10001 10001 11110 10100 10010 10001',V:'10001 10001 10001 10001 10001 01010 00100',W:'10001 10001 10001 10101 10101 11011 10001'}
 rot(342,435,-.22,()=>{box(-142,-24,284,48,K);[...s].forEach((ch,k)=>{patterns[ch].split(' ').forEach((row,i)=>[...row].forEach((v,j)=>{if(v==='1')box(-132+(k*6+j)*5,-17+i*5,5.1,5.1,Y)}))})})
}
function brandArt(p,alpha){
 const v=D.brand.pages[p],f=BRAND_TEXT[p]
 let c=newCanvas(960,alpha)
 if(!alpha){if(v[1])clipPhoto(v[1],0,0,540,960)
 x.drawImage(imgs[p?'br'+p:'brand'],0,0,540,960)}
 for(let [j,l] of f.entries()){box(...l.bg);t(v[j+2],l.align==='center'?l.x+l.w/2:l.x,l.y,l.sz,l.w,l.col,l.weight,l.align,-.019)}
 return c
}
function crop(c,feed){if(!feed||c.height===1440)return c
 const v=newCanvas(720);x.drawImage(c,0,240,1080,1440,0,0,540,720);return v}
// WKLY 매거진. All units are half pixels of the final 1080 px raster.
// Keep glyph proportions at all lengths, with balanced word wrapping for Korean.
function atelier(key,pg,feed,alpha,frame=100){
 const index=['interview','tour','brand','items','venue','trend'].indexOf(key),s=D[key],ps=s.pages,i=pg,first=ps[0],v=ps[i],n=ps.length,end=i===n-1,ix=num(index+1),film=index===2||index===3,
 cases=index===5?ps.slice(2,-2):[],info=s.info||[]
 if(index===2&&(!i||end||s.mode==='w'))return crop(brandArt(pg,alpha),feed)
 const w=newCanvas(film?960:720,alpha)
 const black='#101011',paper='#fffbef',cream='#fff3dd',gold='#ffe300',neon='#e2ff0b',yellow='#fff303',white='#fffef9',pink='#ff388a',blue='#2647ed',red='#e62c1e',brick='#45180f',navy='#0e1b2b',ice='#e4edfd',orange='#ff5b2b',mint='#68eec1',aqua='#a7e3d1',gray='#474741'
 const color=[yellow,blue,'#ffa903',red,ice,mint][index]
 const dark=index===3?brick:index===4?navy:black
 const english=['INTERVIEW','POP-UP TOUR','POP-UP VISIT','ITEM PICKS','SPACE GUIDE','TREND REPORT'][index]
 const series=['What’s 인터뷰','팝업 순례','팝업 브랜드 소개','팝업 아이템 8','공간 대관','트렌드 리포트'][index]
 const clean=s=>String(s??'').trim()
 function measure(s,h=16,wt=900,tr=-.04){font(h,wt,tr);return x.measureText(s).width}
 function word(s,l,y,h,width=480,col=dark,weight=900,align='left',track=-.048){
   let tx=clean(s).replace(/\s*\n\s*/g,' ');if(!tx)return 0
   let z=Math.min(h,h*width/Math.max(.01,measure(tx,h,weight,track)))
   font(z,weight,track)
   let metric=x.measureText(tx)
   x.textAlign=align;x.fillStyle=col;x.fillText(tx,l,y+(metric.actualBoundingBoxAscent-metric.actualBoundingBoxDescent)/2)
   return z
 }
 const center=(q,l,y,h,max,col=dark,wt=900,space=-.04)=>word(q,l,y,h,max,col,wt,'center',space)
 const right=(q,l,y,h,max,col=dark,wt=900,space=-.04)=>word(q,l,y,h,max,col,wt,'right',space)
 const fine=(q,l,y,h,max,col=dark)=>word(q,l,y,h,max,col,800,'left',.026)
 const stamp=(q,l,y,h,max,col=dark)=>right(q,l,y,h,max,col,800,.025)
 // Line lengths include actual letter spacing. Choose the split with even visual weight.
 function flow(q,l,y,bw,bh,h=23,wt=700,col=dark,leading=1.35,maxRows=4,align='left',space=-.03,vertical='middle'){
   const parts=clean(q).split(/\n+/).filter(Boolean)
   if(!parts.length)return
   let z=h,lines=[],gap
   while(z>5){
    font(z,wt,space);lines=[]
    for(let part of parts){
      let atoms=part.split(/\s+/g),words=[]
      for(let atom of atoms){
        if(x.measureText(atom).width<=bw){words.push(atom);continue}
        let chunk=''
        for(let ch of atom){if(chunk&&x.measureText(chunk+ch).width>bw){words.push(chunk);chunk=''}chunk+=ch}
        if(chunk)words.push(chunk)
      }
      let res=Array(words.length+1);res[words.length]={n:0,c:0,rows:[]}
      for(let j=words.length-1;j>=0;j--){
       let str=''
       for(let k=j;k<words.length;k++){
        str+=(j===k?'':' ')+words[k]
        let len=x.measureText(str).width
        if(len>bw&&k>j)break
        let next=res[k+1],cost=next.c+(bw-len)**2*(k===words.length-1&&wt<900?.58:1)
        if(!res[j]||1+next.n<res[j].n||(1+next.n===res[j].n&&cost<res[j].c))res[j]={n:1+next.n,c:cost,rows:[str,...next.rows]}
       }
      }
      if(res[0])lines.push(...res[0].rows)
    }
    gap=z*leading
    if(lines.length<=Math.max(maxRows,parts.length)&&gap*(lines.length-1)+z<=bh+.2)break
    z-=.5
   }
   const pos=align==='center'?l+bw/2:align==='right'?l+bw:l,cy=vertical==='top'?y+z*.5:y+bh/2-(lines.length-1)*gap*.5
   lines.forEach((str,j)=>{font(z,wt,space);x.textAlign=align;x.fillStyle=col;x.fillText(str,pos,cy+j*gap+z*.331)})
   
   return z
 }
 function photo(slot,l,y,bw,bh,r=0,position=null){
   let img=imgs[slot];if(!img)return blank(l,y,bw,bh)
   const [zoom,ax,ay]=position||adjust[slot]||[1,.5,.5],scale=Math.max(bw/img.width,bh/img.height)*Math.max(1,zoom)
   save(()=>{x.beginPath();x.roundRect(l,y,bw,bh,r);x.clip();x.drawImage(img,l+(bw-scale*img.width)*ax,y+(bh-scale*img.height)*ay,scale*img.width,scale*img.height)})
 }
 function tip(l,y,r=1,angle=0,col=black){
  rot(l,y,sl(angle),()=>{x.scale(r,r);path('M-19 -3.7H6L-3.1 -12.7L2 -18L20.5 0L2 18L-3.1 12.7L6 3.7H-19Z',col)})
 }
 function flag(l,y,bw=57){
  let im=imgs.wklyFlag
  if(!im)return
  x.drawImage(im,l,y-bw*im.height/im.width,bw,bw*im.height/im.width)
 }
 function label(q,l,y,bw,bh,fill=black,fg=white,size=18,outline=false){
  box(l,y,bw,bh,fill,outline?dark:null,2.4)
  center(q,l+bw/2,y+bh/2,size,bw-16,fg)
 }
 function block(l,y,bw,bh,fill=white,sh=6,edge=dark,stroke=2.8,rr=0){
   rect(l+sh,y+sh,bw,bh,edge,edge,stroke,rr);rect(l,y,bw,bh,fill,edge,stroke,rr)
 }
 function perforation(l,y,r,stroke=dark){save(()=>{x.setLineDash([5,5]);x.lineCap='butt';line(l,y,r,y,stroke,1.6)})}
 function pip(l,y,r,c=dark){rot(l,y,0,()=>{x.scale(r/30,r/30);path('M0 -34 Q4 -3 28 0 Q4 3 0 34 Q-4 3 -28 0 Q-4 -3 0 -34Z',c)})}
 function tick(l,y,bw,s=7,c=black,bg=white){
  let m=Math.round(bw/s);s=bw/m
  box(l,y,bw,2*s,bg)
  for(let i=0;i<m;i++)box(l+s*i,y+i%2*s,s+.2,s+.2,c)
 }
 function strip(top=24,ink=dark,txt=english,rule=true){
  logo(24,top,92,ink)
  line(131,top+4,131,top+27,ink,2.2)
  fine(txt,145,top+16,16.5,247,ink)
  const item=num(i+1)+'   /   '+num(n)
  if(i)stamp(item,515,top+16,17,104,ink)
  else {
   for(let a=0;a<3;a++)poly([453+22*a,top+6,453+22*a,top+26,466+22*a,top+16],a<2?ink:null,ink,2)
  }
  if(rule)line(24,top+46,516,top+46,ink,2.4)
 }
 function footer(left,rightText,ink=dark){
  line(25,652,515,652,ink,2.4)
  word(left,25,685,18,289,ink,800,'left',-.02)
  right(rightText,473,685,18,145,ink,900)
  tip(501,685,.57,-45,ink)
 }
 function indexBar(labelText,fg=dark){
  word(labelText,25,680,16,285,fg,800,'left',-.01)
  let pitch=Math.min(28,175/n)
  for(let j=1;j<=n;j++){let a=516-(n-j+1)*pitch;box(a,677,pitch-4,8,j===i+1?fg:null,fg,1.6)}
 }
 function pin(l,y,mag=1,angle=0){
   rot(l,y,sl(angle),()=>{x.scale(mag,mag)
    let face='M-12 44 C-17 25 -49 -12 -44 -40 C-40 -64 -20 -79 3 -79 C31 -79 49 -58 47 -33 C45 -5 6 24 -12 44Z'
    let legs='M-14 30L-36 57L-48 47Q-54 43 -59 51Q-64 60 -57 65L-37 80Q-32 84 -27 77L-3 39Z M6 25L29 49L20 59Q5 60 2 71Q-1 80 11 80H31Q35 80 38 73L48 48L20 15Z'
    path(legs,black,white,11);path(face,pink,white,11)
    path(legs,black);path(face,pink,black,2.8)
    for(let j of [-1,1]){let a=j*10-5;ell(a,-39,10.2,17,white,black,2.1,.42);ell(a-3.8,-42,5.1,10.2,black,null,0,.42)}
    path('M-15 -13 Q-6 -1 6 -14',null,black,3.3)
    for(let j=0;j<3;j++){let a=47+1*j,b=9+9*j;line(a,b,a+23,b-10+j*3,white,9);line(a,b,a+23,b-10+j*3,black,3)}
   })
 }
 function giftStrip(y,bg=cream){
   for(let j=0;j<12;j++){let a=j*45,f=j%2?bg:red;box(a,y-145,45,145,f);path('M'+a+' '+y+' v7 a22.5 22.5 0 0 0 45 0 v-7',f,brick,2.2)}
 }
 function captionPlate(l,y,bw,bh,fill=white){
  box(l+9,y-9,bw,bh,fill,black,2.4);box(l+4.5,y-4.5,bw,bh,fill,black,2.4);box(l,y,bw,bh,fill,black,2.4)
 }



 // 472 × 350 editorial map. Positions group the three districts only.
 function districtMap(l,y,bw,bh,showNumbers=true){
  save(()=>{
    x.translate(l,y);x.scale(bw/472,bh/350);x.beginPath();x.rect(0,0,472,350);x.clip()
    const ink='#101015',sand='#f2ead8',beige='#fff9eb',park='#cce6bc',water='#b6b2fc',mark='#ff3996'
    box(0,0,472,350,sand)
    const roads=[
     'M-30 41L80 17L135 48L171 47L194 20L247 32L299 8L323 19L337 71L383 100L478 46',
     'M-5 115L36 97L88 86L159 99L202 151L269 140L312 108L363 113L422 100L482 129',
     'M-4 75L35 60L109 86L142 151L141 223L189 277L251 357',
     'M10 -14L35 60L34 170L49 216L23 293L31 319L71 360',
     'M80 -20L80 17L67 71L88 86L88 161L113 175L111 206',
     'M132 -17L120 33L133 66L200 81L267 62L306 60L331 45',
     'M188 -9L188 29L164 81L169 113L152 132L174 161L147 217',
     'M235 -6L233 24L249 64L253 117L260 144L242 177L267 210L277 250L258 306L268 365',
     'M284 -10L301 67L301 111L320 160L335 227L396 302L440 352',
     'M366 -9L377 77L394 103L409 137L473 161',
     'M448 -15L417 39L430 93L455 164L431 204L443 240L416 279L407 362',
     'M351 38L426 56L495 5','M-6 130L93 140L151 127L184 115L243 121L311 165L391 132L469 88',
     'M-14 339L40 315L76 289L125 308L181 313L252 293L304 312L340 349',
     'M-14 254L46 275L85 263L128 234L188 227L226 251L288 239L385 249L490 228',
     'M75 355L98 318L134 294L167 247L210 212L229 162L280 177L342 166L397 217L464 180',
     'M174 354L159 289L164 229L190 192L224 169L209 94L197 56L203 -10',
     'M380 354L359 315L320 307L316 247L266 190L203 181L179 179',
     'M300 362L320 306L373 286L442 300L475 331','M-9 176L67 159L142 189L212 185L289 218L372 197L402 175L491 162',
     'M373 291L345 237L368 188L345 110L335 70L415 35L428 -22'
    ]
    for(let [j,a] of roads.entries())path(a,null,'#fffefc',j%3===1?5.1:3.2)
    for(let r of ['M139 2L166 2L174 23L156 35L125 29Z','M297 12L316 20L331 52L314 59Z','M-6 113L18 104L27 80L-9 93Z','M192 100Q192 94 211 90L231 59L252 72L280 81L288 93L271 113L225 102Z','M366 202L414 167L451 186L413 207Z','M386 97L406 87L418 111L399 121Z','M289 282L332 259L358 302L331 314L318 294Z','M100 299L75 285L35 326L75 354Z','M450 255L480 245L476 291Z'])path(r,park)
    const river='M-38 137C53 153 92 220 172 218C233 217 240 260 315 242C371 226 398 265 505 196'
    path(river,null,'#fffefd',52);path(river,null,water,46)
    path('M7 238Q47 230 104 265L177 258L206 302L98 324L9 259Z',park)
    path('M25 252L92 287L187 269M168 339L132 282L126 247',null,white,4)
    function bridge(a,b,angle,arch){
     rot(a,b,sl(angle),()=>{
      rect(-4,-39,8,79,beige,ink,1.65)
      for(let n of [-18,19]){rect(-8,n-2,16,4,beige,ink,1.2)}
      if(arch)path('M-6 -31Q-24 0 -6 31M6 -31Q24 0 6 31',null,ink,1.5)
      for(let j=-2;j<=2;j++){let z=j*9;line(-6,z,-14+Math.abs(j)*2,z,ink,1.3);line(6,z,14-Math.abs(j)*2,z,ink,1.3)}
     })
    }
    bridge(116,210,27,true);bridge(330,240,-13,true)
    function tree(a,b,r=1){
     rot(a,b,0,()=>{x.scale(r,r)
      path('M-3 -6Q-11 -2 -10 -14Q-16 -20 -8 -24Q-4 -37 5 -29Q12 -28 9 -22Q19 -15 9 -10Q7 -1 2 -5Z',beige,ink,1.8)
      path('M0 2V-19 M-5 -15L0 -11L5 -17',null,ink,1.7)})
    }
    for(let [a,b,h] of [[10,53,.65],[21,51,.85],[130,149,.78],[144,151,.49],[270,107,.66],[280,107,.46],[308,73,.69],[430,36,.77],[446,42,.97],[315,203,.93],[300,203,.72],[460,202,.72],[29,312,1.1],[43,311,.82],[190,325,.74],[375,308,.9],[389,309,.71]])tree(a,b,h)
    rot(236,91,0,()=>{
     path('M-19 1Q-15 -8 -9 -6Q-5 -16 1 -11Q6 -15 12 -6Q21 -8 24 3',beige,ink,1.8)
     path('M-4 -11L-2 -35L-8 -40V-50H8V-40L2 -35L4 -11Z M-7 -51L-3 -55H3L7 -51 M-2 -55L0 -86L2 -55',beige,ink,1.9)
     rect(-9,-50,18,4,ink);rect(-9,-42,18,2,ink);line(-5,-25,5,-25,ink,1.8)
    })
    // Hongdae club and café, industrial sawtooth roof in Seongsu, twin office towers in Yeouido.
    rot(84,143,0,()=>{
     path('M-32 1V-28L-10 -42L14 -28V1Z M14 1V-28L-10 -42L13 -42L37 -29V1Z',beige,ink,2)
     path('M-23 0V-15C-23 -33 4 -33 4 -15V0Z',beige,ink,1.8);rect(-18,-15,17,15,white,ink,1.5)
     for(let i=0;i<3;i++)rect(19+i*5,-24,2,21,ink)
     path('M-51 -28V-44L-40 -47V-32',null,ink,2.5);ell(-54,-27,4,3,ink);ell(-43,-31,4,3,ink)
    })
    rot(390,191,0,()=>{
      path('M-38 1V-23L-14 -41V-23L11 -41V-23L36 -41V1Z',beige,ink,2.2)
      for(let j=0;j<3;j++){
        let a=-33+j*24;rect(a,-17,17,18,beige,ink,1.8)
        for(let m=1;m<4;m++)line(a+4.25*m,-16,a+4.25*m,0,ink,1.1)
        line(a,-8,a+17,-8,ink,1.2)
      }
    })
    rot(123,324,0,()=>{
     path('M-42 0V-39L-18 -46L-10 -43V-30L1 -31V-56L24 -62L31 -58V0Z',beige,ink,2)
     rect(-9,-26,19,26,beige,ink,2)
     for(let j=0;j<6;j++)line(-37,-34+j*6,-21,-37+j*6,ink,1.5)
     for(let j=0;j<9;j++)line(6,-51+j*5,22,-55+j*5,ink,1.4)
     line(-17,-43,-17,0,ink,1.5);line(25,-58,25,0,ink,1.8)
     line(-51,1,40,1,ink,2.1)
    })
    center('한강',253,239,13,56,'#453c9c',800,.06)
    for(let [j,[a,b]] of [[370,145],[185,293],[74,100]].entries()){
      rot(a,b,0,()=>{
       let outline='M0 0C-8 -12 -38 -38 -38 -59 A38 38 0 1 1 38 -59 C38 -38 9 -12 0 0Z'
       path(outline,mark,white,8);path(outline,mark,black,2.9)
       center(ps[j+1][2],0,-62,ps[j+1][2].length===3?19:23,61,black)
       if(showNumbers)center('ABCDEF'[j*2]+'·'+'ABCDEF'[j*2+1],0,-41,13,46,black,900,.01)
      })
    }
    flag(410,331,49)
  })
 }



 function cover(){
  if(key==='interview'){
    box(0,0,540,720,yellow)
    photo(first[1],14,14,512,661)
    fade(14,14,512,277,'#07070ae9','#05050a00')
    fade(14,459,512,216,'#05040900','#0202059c')
    logo(212,31,113,W)
    block(34,92,270,88,white,6,black,3)
    center('What’s',169,134,75,245,black,900,-.071)
    word(first[3],325,124,20,171,white)
    word(datesInterview(),325,151,15,172,yellow,800,'left',-.01)
    block(130,175,369,75,white,6,black,3)
    flow(first[2],141,178,347,66,46,900,black,1.06,2,'center',-.054)
    cursor(74,204,.55)
    flag(45,493,59)
    rot(345,449,sl(-2),()=>{
      if(s.transcript){x.translate(-342,-435);sticker('INTERVIEW')}
      else{label('FIELD   Q&A',-112,-26,224,53,black,yellow,30)}
    })
    captionPlate(44,528,444,112,white)
    flow(first[4],59,536,312,94,40,900,black,1.12,2,'left',-.048)
    pin(418,582,.53,10)
    tick(14,663,512,8,black,yellow)
    fine('THE WEEKLY    /    WHAT’S',22,699,13.5,287)
    right('세 가지 질문',472,698,16,163);tip(502,698,.49,-45)
  }else if(key==='tour'){
    box(0,0,540,720,blue)
    strip(23,white,english,false)
    block(22,78,487,104,neon,6,black,3.1)
    word(first[3],36,128,87,360,black,900,'left',-.06)
    line(392,95,392,164,black,2.1)
    if(s.schedule){center('6곳',448,128,47,93)}
    else tip(449,130,1.46,-45)
    block(23,204,487,349,paper,6,black,3.1,2)
    if(s.schedule)districtMap(25,206,483,345)
    else {photo(first[1],25,206,483,345);flag(433,548,63)}
    box(23,204,487,349,null,black,3)
    word(first[2],23,610,50,492,white)
    line(23,652,515,652,white,2)
    word((s.schedule?"지역 개요도   /   ":"")+first[5],23,684,18,294,white,800,'left',-.012)
    right(s.schedule?'주소와 일정':'현장 둘러보기',472,684,20,194,neon);tip(501,684,.61,-45,neon)
  }else if(key==='items'){
   box(0,0,540,960,cream)
   x.translate(0,120)
   giftStrip(11-34*(1-snap(0,10)))
   logo(218,58,103,red)
   stamp('FIELD  PICKS',513,74,13,153,red)
   fine('THE  WEEKLY',26,74,13,155,red)
   word('팝업 아이템',27,159,80,361,red,900,'left',-.065)
   save(()=>{
   const k=snap(2,10)
   x.translate(454,159);x.scale(.68+.32*k,.68+.32*k);x.rotate(-.66*(1-k));x.translate(-454,-159)
   circ(454,159,58,red)
   center('8',454,158,116,95,cream,900,-.035)
   })
   shelves(24,232,491,355)
   flow(first[2],23,605,414,59,36,900,brick,1.07,2,'left',-.05)
   rot(493,704,-.24*(1-snap(12,10)),()=>flag(-38,1,50))
   fine(first[3],25,686,15,379,red)
   tick(0,714,540,10,red,cream)
   box(0,733,540,108,red)
  }else if(key==='venue'){
    box(0,0,540,720,ice)
    strip(20,navy,'공간 대관',false)
    word(info[0],21,117,91,361,navy,900,'left',-.067)
    label(info[1],392,95,124,52,navy,ice,25)
    photo('c19',24,187,272,373)
    photo('c24',303,187,213,373)
    label(info[6],35,200,84,35,navy,white,18)
    label(info[7],314,200,84,35,navy,white,18)
    circ(299.5,371,32,orange,ice,3)
    rot(299.5,371,0,()=>path('M-22 0L-11 -11L-7 -7L-11 -3H11L7 -7L11 -11L22 0L11 11L7 7L11 3H-11L-7 7L-11 11Z',white))
    flag(445,556,63)
    word(info[5],24,607,38,323,navy)
    right(info[4],515,612,17,175,navy,800)
    line(24,650,516,650,navy,2.5)
    word(info[2],25,682,26,250,navy);right(info[3],514,682,26,220,navy)
  }else if(key==='trend'){
    box(0,0,540,720,mint)
    strip(22,black,english)
    center(first[2],270,134,86,498,black,900,-.061)
    box(31,208,486,328,black)
    photo(first[1],29,201,478,324)
    perforatedFilm(24,197,490,334,mint)
    rot(404,204,sl(4),()=>{block(-91,-23,182,46,gold,3,black,2.6);center(first[5],0,0,25,166)})
    rot(97,483,-.102,()=>{block(-55,-44,110,88,'#ff602e',4,black,2.6)
      center(num(cases.length),0,-9,53,84);center('CASES',0,24,15,86,black,900,.038)})
    flag(438,642,65)
    flow(first[3],24,557,397,84,38.5,900,black,1.1,2,'left',-.052)
    footer(first[4],'리포트 읽기')
  }
 }
 function datesInterview(){return ps[1]?.[3]||''}
 function snap(delay,span){
   const t=Math.min(1,Math.max(0,(frame-delay)/span))-1
   return 1+2.45*t*t*t+1.45*t*t
 }
 function shelves(l,y,bw,bh){
   rect(l+3,y+5,bw,bh,brick,brick,2.2,8)
   rect(l,y,bw,bh,'#f67447',brick,2.8,8)
   let pitch=(bw-11)/4,rowH=bh/2
   for(let j=0;j<2;j++){
    let by=y+j*rowH
    for(let a=0;a<4;a++){
     let px=l+8+pitch*a,slot='p'+(j*4+a)
     rect(px,by+8,pitch-5,rowH-43,cream,null,0,4)
     center(num(j*4+a+1),px+pitch*.5-2.5,by+rowH*.5-14,44,77,red)
     let dt=frame-2-2*(j*4+a)
     if(dt>=0) save(()=>{
        const t=Math.max(0,1-dt/6)
        x.beginPath();x.roundRect(px,by+8,pitch-5,rowH-43,4);x.clip()
        x.translate(0,Math.ceil((rowH-43)*t*t*t))
        photo(slot,px,by+8,pitch-5,rowH-43,4)
     })
     rect(px,by+8,pitch-5,rowH-43,null,brick,2.2,4)
    }
    rect(l-5,by+rowH-34,bw+10,34,aqua,brick,2.4,4)
    for(let a=0;a<4;a++){
      let px=l+5.5+pitch*(a+.5)
      rect(px-28,by+rowH-30,56,26,cream,brick,1.8,3)
      center(num(j*4+a+1),px,by+rowH-17,21,47,red,900,.012)
    }
   }
 }
 function perforatedFilm(l,y,bw,bh,bg){
   box(l,y,bw,bh,null,black,5)
   for(let xx of [l,l+bw-21]){
    box(xx,y,21,bh,black)
    const rows=Math.max(3,Math.round(bh/22)),dy=bh/rows
    for(let j=0;j<rows;j++)rect(xx+5,y+j*dy+dy*.24,11,dy*.52,bg,null,0,1.2)
   }
 }



 function story(){
   if(index===0) interview()
   else if(index===1) tour()
   else if(index===4) venue()
   else if(index===5) report()
 }
 function interview(){
    box(0,0,540,720,yellow)
    if(i===1||end){
      photo(v[1],14,14,512,end?636:450)
      fade(14,14,512,200,'#0e0608d8','#00000000')
      fade(14,325,512,end?325:135,'#00000000','#0e0608af')
      strip(25,white,'WHAT’S   /   INTERVIEW',false)
      if(end){
        flag(406,469,93)
        label(v[2],39,368,241,46,yellow,black,23,true)
        captionPlate(39,430,451,184)
        flow(v[3],56,442,411,100,39,900,black,1.16,2,'left',-.052)
        line(57,554,470,554,black,2)
        word(v[4],56,584,25,413)
      }else{
        box(14,451,512,180,black);label(v[3],37,354,241,45,yellow,black,20,true)
        captionPlate(37,415,457,199)
        word(v[2],54,454,38,426)
        flow(v[4],55,490,421,105,21.5,600,black,1.36,4)
      }
      tick(14,644,512,7,black,yellow)
      indexBar(end?v[5]:first[2])
      return
    }
    strip(21,black,'WHAT’S   /   '+first[3])
    photo(v[1],24,85,490,283)
    box(24,85,490,283,null,black,2.6)
    captionPlate(25,424,478,213)
    block(24,332,70,73,black,4)
    center('Q'+(i-1),58,368,37,60,yellow)
    block(94,332,416,73,white,4)
    flow(v[2],107,337,392,63,30,900,black,1.09,2)
    word(v[3],43,465,31.5,442)
    perforation(44,494,481)
    flow(v[4],44,507,438,114,22,600,black,1.41,4)
    indexBar(first[2])
 }
 function tour(){
   let spot=[blue,blue,'#167d50','#f8669f',blue,blue][i]||blue,fg=i===3?black:white
   box(0,0,540,720,spot)
   strip(21,fg,'POP-UP TOUR')
   if(!s.schedule||end){
     block(23,92,485,340,paper,6)
     if(s.schedule)districtMap(24,93,483,338)
     else {photo(v[1],24,93,483,338);if(end)flag(425,427,68)}
     block(24,460,485,68,neon,5)
     word(v[2],39,495,39,451,black)
     if(end){
        flow(v[3],26,555,354,80,29,900,fg,1.17,2)
        pin(458,588,.66,13)
     }else{
        word(v[3],24,565,23,490,fg)
        flow(v[4],25,591,485,60,19,700,fg,1.35,3)
     }
     indexBar(first[2],fg);return
   }
   if(i<4){
     const a=(i-1)*2
     word(v[2],24,122,73,314,fg)
     right('ABCDEF'[a]+' + '+'ABCDEF'[a+1],510,121,45,184,fg,900)
     for(let row=0;row<2;row++){
       let y=183+row*239,j=3+row*5
       block(23,y,485,215,paper,6)
       box(23,y,67,66,neon,black,2.8)
       center('ABCDEF'[a+row],57,y+33,51,58)
       flow(v[j],105,y+3,389,60,30,900,black,1.08,2,'left',-.047)
       line(23,y+66,508,y+66,black,2.5)
       word(v[j+1],40,y+94,24,446)
       word(v[j+2],40,y+127,21,446,black,600)
       perforation(24,y+154,507)
       for(let z of [23,508])circ(z,y+154,8,spot,black,2.4)
       label(v[j+4],40,y+168,124,34,black,white,18)
       right(v[j+3],487,y+185,29,277,black,900,-.017)
     }
     indexBar(first[5],fg);return
   }
   let list=[],base=Number((s.asof||'').split('-')[1])
   ps.slice(1,4).forEach((row,m)=>{
     for(let j of [3,8]){
       let q=clean(row[j+3]).split(/[~–—-]/g).pop().trim(), [mo,d]=q.split('.').map(Number)
       list.push({letter:'ABCDEF'[list.length],title:row[j],district:row[2],date:q,sort:((mo<base?12:0)+mo)*32+d})
     }
   })
   list.sort((a,b)=>a.sort-b.sort)
   word(v[2],24,122,47,382,white)
   pin(459,126,.52,-4)
   block(24,186,486,377,paper,6)
   for(let [j,item] of list.entries()){
      let y=186+62.8*j
      if(j)line(24,y,510,y,black,2)
      label(item.letter,36,y+12,38,38,neon,black,25,true)
      word(item.title,86,y+22,22,308)
      word(item.district,87,y+46,16,302,gray,700)
      right(item.date,498,y+31,26,97)
   }
   flow(v[3],24,582,489,62,21.4,700,white,1.3,2)
   indexBar(first[5],white)
 }
 function venue(){
   let [slot,tag,title,sub,body]=s.body[i-1]
   box(0,0,540,720,end?navy:ice)
   let ink=end?ice:navy
   strip(21,ink,'공간 대관    /    '+info[0])
   word(title,24,120,44,492,ink)
   if(i===3&&slot==='c24'&&imgs.c9){
     photo('c9',24,169,184,282)
     photo(slot,215,169,301,282)
   }else photo(slot,24,169,492,282)
   box(24,169,492,282,null,ink,1.8)
   label(num(i)+'   '+tag,24,169,160,37,navy,white,16.5)
   if(end)flag(432,448,74)
   line(24,464,516,464,ink,1.4)
   for(let q=0;q<=20;q++){
     let l=24+24.6*q
     if(q===0||q===20)line(l-5,470,l+5,458,orange,4)
     else line(l,464,l,464-(q%5===0?9:4),ink,1.4)
   }
   box(24,489,13,25,orange)
   word(sub,48,503,29,466,ink)
   flow(body,25,538,488,100,22,600,ink,1.4,4,'left',-.025,'top')
   line(24,650,516,650,ink,2)
   indexBar(end?'THE WEEKLY   /   SPACE GUIDE':info[1]+'    /    '+info[4],ink)
 }
 function filmRow(y,h,tag){
    const pitch=497/cases.length
    cases.forEach((c,j)=>{
      let a=24+j*pitch
      photo(c[1],a,y,pitch-6,h,0,[1,.5,.83])
      box(a,y,pitch-6,h,null,black,3)
      if(tag)label(c[5],a,y+h-40,pitch-6,40,black,mint,21)
    })
 }
 function report(){
   box(0,0,540,720,mint)
   strip(21,black,'TREND REPORT')
   if(i===1){
     flow(v[2],23,82,490,113,50,900,black,1.09,2,'left',-.057)
     filmRow(223,261,true)
     flow(v[3],25,510,479,118,24,700,black,1.41,4)
   }else if(end){
     filmRow(94,202,false)
     flag(443,445,66)
     flow(v[2],24,327,404,106,45,900,black,1.12,2,'left',-.057)
     flow(v[3],26,453,468,72,23.5,700,black,1.34,2)
     block(24,553,485,70,gold,6)
     word(v[4],39,588,24,409)
     tip(473,588,.77,-45)
   }else if(i===n-2){
     word(v[2],24,126,46,492)
     for(let j=0;j<3;j++){
        let y=194+151*j,c=cases[j]
        block(24,y,485,126,paper,5)
        if(c){photo(c[1],26,y+2,111,122,0,[1,.5,.91]);line(139,y,139,y+126,black,2.5)}
        else box(26,y+2,111,122,gold)
        label(num(j+1),154,y+13,54,33,black,mint,22)
        box(457,y+15,30,30,null,black,2.6)
        flow(v[3+j],154,y+49,337,68,25.5,900,black,1.22,2)
     }
   }else{
     photo(v[1],26,91,488,308,0,adjust[v[1]]||[1,.5,.81])
     perforatedFilm(24,89,492,312,mint)
     rot(121,397,sl(-3),()=>{block(-79,-23,158,46,gold,3);center(num(i-1)+'   /   '+v[5],0,0,24,142)})
     right(v[3],516,426,18,286)
     word(v[2],23,480,39,492)
     flow(v[4],25,526,484,111,22.5,650,black,1.43,4,'left',-.028,'top')
   }
   line(24,651,516,651,black,2)
   indexBar(end?v[5]:first[5]+'    /    '+first[4])
 }



 function reel(){
    if(end){
      box(0,0,540,960,cream)
      giftStrip(113)
      logo(209,174,120,red)
      center(first[2],270,254,33,446,brick)
      shelves(58,302,424,308)
      flow(v[2],34,637,385,79,37,900,brick,1.1,2)
      word(v[3],34,743,23.5,387,red)
      flag(425,762,62)
      tick(0,798,540,12,red,cream)
      box(0,822,540,138,red)
      return
    }
    if(!alpha)photo(v[1],0,0,540,960)
    fade(0,425,540,570,'#0b090700','#08040196')
    if(index===2){
       block(28,165,209,42,'#ffb507',4,black,2.4)
       logo(38,173,83,black)
       line(132,174,132,198,black,1.8)
       center('VISIT',183,186,21,86,black,900,.018)
       block(29,599,404,75,white,5,black,2.7)
       block(29,557,125,42,'#ffb507',0,black,2.7)
       center(num(i)+'   /   04',92,578,22,109)
       word(v[2],43,636,39,373,black)
       label(v[3],29,678,407,46,black,white,23)
       tick(29,724,407,7,black,'#ffb507')
    }else{
       rect(28,151,228,53,cream,brick,2.3,26.5)
       logo(46,164,82,red)
       line(140,163,140,192,red,2)
       center('PICKS   8',193,178,20,94,red,900,.01)
       block(28,587,404,136,cream,5,brick,2.5,7)
       label(v[3],29,547,218,42,aqua,brick,22,true)
       circ(81,643,40,red)
       center(num(i),81,643,41,73,cream)
       word(v[2],136,636,39,281,brick)
       word(v[4],136,683,21,282,brick,750)
       for(let j=1;j<9;j++)rect(45+47*j-47,700,42,8,j<=i?red:'#e5d2b6',null,0,4)
    }
 }


 if(!i)cover()
 else if(film)reel()
 else story()
 return crop(w,feed)
}

const base={}
let ready=null
async function image(src){const im=new Image();im.src=src;await im.decode();return im}
/** 글꼴 셋과 로고 · 브랜드 판. 한 번만 */
export function loadStudio(){
 return ready??=(async()=>{
  await Promise.all([[700,'Bold'],[800,'ExtraBold'],[900,'Black']].map(async([w,n])=>{
   const f=new FontFace('Pretendard Studio','url(/fonts/board/Pretendard-'+n+'.woff2)',{weight:String(w)});document.fonts.add(await f.load())}))
  const [black,wklyFlag,brand,br5]=await Promise.all(['logo.png','flag.png','brand-cover.webp','brand-end.webp'].map(f=>image('/studio/'+f)))
  Object.assign(base,{black,wklyFlag,brand,br5})
 })().catch(e=>{ready=null;throw e})
}
/** 한 장 그리기. photos: 자리 → 그림 · frame: 아이템 릴스 표지의 움직임(0~23) */
export function drawPage(key,data,page,photos,adj,{feed=true,alpha=false,frame=100}={}){
 imgs={...photos,...base};adjust=adj;D={[key]:data}
 try{return atelier(key,page,feed,alpha,frame)}finally{imgs={};D=undefined}
}
