import {edition} from './editions.ts'
import {fabrication} from './fabrication.ts'
import * as T from 'three'
import {RoundedBoxGeometry} from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import {type Item,materials} from './geometry.ts'
import {type Analysis,type Field} from './infer.ts'
import {volume} from './volume.ts'

export function assembly(i:Item,a:Analysis,d:Field|undefined,colors:string[],detail:boolean,photo?:HTMLImageElement,post=Number(i.k.slice(5))){
 const root=new T.Group(),g=new T.Group()
 root.add(g);root.userData.id=i.id
 const material=(color:string,roughness=.48,metalness=.02)=>new T.MeshStandardMaterial({color,roughness,metalness,side:T.DoubleSide})
 const base=material(i.plain?materials[i.mat].color:colors[0],i.plain&&i.mat===4?.27:.43,i.plain&&i.mat===4?.66:.06)
 const trim=material(i.plain?'#4e514f':colors[1],.33,.24),steel=material('#afb6b9',.26,.7),black=material('#222628',.39,.27)
 const ivory=material('#f6f3ed',.39),gold=material('#d39f4d',.26,.65)
 const glass=new T.MeshPhysicalMaterial({color:'#e2f6fa',roughness:.09,metalness:.04,transparent:true,opacity:.16,depthWrite:false,side:T.DoubleSide})
 const light=material('#fff6d6')
 light.emissive.set('#ffe4ae');light.emissiveIntensity=1.25
 const seg=detail?64:26
 function part(name:string,m:T.Material,geo:T.BufferGeometry,x=0,y=0,z=0){
   const mesh=new T.Mesh(geo,m)
   mesh.name=name;mesh.position.set(x,y,z);mesh.receiveShadow=mesh.castShadow=m!==glass
   g.add(mesh);return mesh
 }
 const B=(name:string,m:T.Material,w:number,h:number,d:number,x:number,y:number,z:number,r=0)=>
   part(name,m,r&&detail?new RoundedBoxGeometry(w,h,d,2,r):new T.BoxGeometry(w,h,d),x,y,z)
 const C=(name:string,m:T.Material,w:number,h:number,d:number,x:number,y:number,z:number,top=1)=>{
   const o=part(name,m,new T.CylinderGeometry(.5*top,.5,h,seg),x,y,z);o.scale.set(w,1,d);return o
 }
 function pipe(name:string,m:T.Material,points:number[][],r:number){
   const line=new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z)))
   part(name,m,new T.TubeGeometry(line,points.length===2?1:detail?42:18,r,detail?12:7,false))
 }
 function lathe(name:string,m:T.Material,points:number[][]){
   const geo=new T.LatheGeometry(points.map(([x,y])=>new T.Vector2(x,y)),seg)
   geo.normalizeNormals()
   return part(name,m,geo)
 }
 function band(name:string,m:T.Material,y:number,r:number,thick:number){
   const ring=part(name,m,new T.TorusGeometry(r,thick,detail?12:6,seg),0,y)
   ring.rotation.x=Math.PI/2
 }
 const amount=(i.relief??65)/100
 const signs=[-1,1]
 function feet(w:number,z:number,h:number){
   for(const side of signs)for(const end of signs){
     C('높이 조절발',steel,.052,h,.07,side*w,-h*.45,end*z)
     C('미끄럼 방지 패드',black,.074,h*.4,.095,side*w,-h,end*z)
   }
 }
 function doors(y:number,h:number,z:number,side:number){
   for(const s of signs){
     B('수납문',base,.456,h,.034,s*.231,y,z,.005)
     B('손잡이',black,.092,.014,.032,s*.084,y+h*.35,z+side*.025,.004)
     for(const k of signs)if(detail)B('경첩',steel,.009,.044,.011,s*.452,y+k*h*.31,z+side*.016)
   }
 }
 function products(y:number,z:number,cols:number,height:number){
   const p=.84/cols
   for(let k=0;k<cols;k++){
     const x=p*(k+.5)-.42,h=height*(.68+.09*((k*5)%4))
     B('진열 샘플',k%3===1?ivory:trim,p*.78,h,.16,x,y+.5*h,z,.004)
     if(detail)B('띠',k%3===1?trim:ivory,p*.66,.15*h,.004,x,y+.52*h,z+Math.sign(z)*.081)
   }
 }
 const design=edition(i,post)
 if(!design||design.retain)switch(a.shape){
 case 'spin':case 'sculpt':
   if(d)part('단면 복원',base,volume(d,a,detail,amount))
   else C('불러오는 중',base,1,1,1,0,.5,0)
   break
 case 'cup':{
   base.metalness=.68;base.roughness=.235
   // Continuous inner and outer walls, rolled rim, stepped foot and two returning handles.
   const profile=[[0,.354],[.084,.354],[.105,.39],[.158,.422],[.207,.48],[.263,.579],[.298,.706],[.314,.92],[.323,.987],[.312,1],[.295,.989],[.285,.915],[.273,.71],[.242,.594],[.189,.497],[.132,.445],[.073,.415],[0,.414]]
   if(a.basis==='사례별 구조 보정'&&a.shape==='cup'||i.k==='case-175262982'&&!i.crop){
     const shell=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),seg,.85,2*Math.PI-1.7)
     shell.normalizeNormals();part('금속 잔',base,shell)
     const window=glass.clone();window.opacity=.15
     const panel=new T.LatheGeometry(profile.map(([x,y])=>new T.Vector2(x,y)),24,-.85,1.7)
     panel.normalizeNormals();part('전면 투명창',window,panel).castShadow=false
     lathe('개구부 상단',base,[[.31,.916],[.32,.919],[.32,.983],[.3,.983]])
     lathe('개구부 하단',base,[[0,.355],[.105,.388],[.17,.429],[.217,.495],[.193,.495],[.121,.44],[0,.414]])
     for(const s of signs)pipe('창틀',gold,[[s*.159,.488,.14],[s*.22,.694,.194],[s*.235,.92,.208]],.007)
     for(let row=0;row<3;row++){
       const num=8+row,rad=.119+.021*row
       for(let k=0;k<num;k++){
         const angle=2*Math.PI*(k+row*.47)/num
         part('추첨 구슬',trim,new T.SphereGeometry(.046,detail?18:10,detail?12:7),Math.sin(angle)*rad,.526+.084*row,Math.cos(angle)*rad)
       }
       part('추첨 구슬',trim,new T.SphereGeometry(.049,16,10),0,.517+.091*row,0)
     }
   }else lathe('잔과 안쪽 벽',base,profile)
   lathe('받침과 기둥',base,[[0,0],[.217,0],[.222,.018],[.208,.04],[.18,.056],[.173,.084],[.15,.098],[.103,.17],[.076,.262],[.066,.324],[.09,.337],[.097,.363],[0,.372]])
   for(const s of signs)pipe('손잡이',base,[[s*.293,.878,0],[s*.344,.936,0],[s*.435,.922,0],[s*.471,.826,0],[s*.443,.703,0],[s*.369,.605,0],[s*.205,.488,0]],.029+amount*.007)
   for(const [y,r] of [[.986,.317],[.933,.313],[.364,.091],[.325,.08],[.074,.178],[.022,.214]])band('금속 테두리',gold,y,r,.008)
   break}
 case 'tube':{
   lathe('뚜껑',ivory,[[0,0],[.239,0],[.251,.014],[.251,.129],[.237,.134],[0,.134]])
   const h=part('용기',base,new T.CylinderGeometry(.486,.249,.825,seg,28),0,.55)
   const pos=h.geometry.getAttribute('position')
   for(let j=0;j<pos.count;j++){
     const y=(pos.getY(j)+.4125)/.825
     pos.setZ(j,pos.getZ(j)*(.99-.955*y*y))
   }
   h.geometry.computeVertexNormals()
   B('밀봉선',base,1,.04,.045,0,.976,0,.006)
   if(detail)for(let k=0;k<54;k++)B('압착 주름',ivory,.005,.035,.047,k/54-.488,.976,0)
   C('캡 연결부',trim,.495,.014,.495,0,.136,0)
   break}
 case 'kiosk':{
   feet(.367,.362,.012)
   const joint=.54+(a.split-.57)*.16,tilt=.18+amount*.2
   B('바닥 받침',black,.88,.031,.93,0,.016,0,.008)
   B('본체',base,.9,joint-.03,.87,0,(joint+.03)/2,0,.009)
   B('후면 점검문',trim,.75,joint*.77,.035,0,joint/2,-.441,.012)
   B('후면 내부 패널',base,.714,joint*.73,.028,0,joint/2,-.451,.009)
   for(let j=0;j<7;j++)B('통풍구',black,.45,.007,.008,0,.116+j*.014,-.466,.002)
   for(const s of signs)for(const q of signs)C('고정 나사',steel,.017,.014,.017,.32*s,joint/2+.164*q,-.467).rotation.x=Math.PI/2
   B('프레임',base,.91,1-joint,.53,0,(joint+1)/2,-.157,.024)
   const screen=(name:string,m:T.Material,w:number,h:number,d:number,x:number,y:number,z:number)=>{
     const unit=B(name,m,w,h,d,x,(joint+1)/2+y*Math.cos(tilt)+z*Math.sin(tilt),.25-y*Math.sin(tilt)+z*Math.cos(tilt),.009)
     unit.rotation.x=-tilt;return unit
   }
   screen('경사 헤드',trim,1,1-joint,.239,0,0,0)
   screen('베젤',black,.438,.261,.024,0,0,.12)
   screen('터치 유리',material('#34435b',.12,.45),.385,.222,.008,0,0,.136)
   screen('카드 리더',black,.18,.019,.06,.328,-.134,.136)
   B('후면 뚜껑',trim,.82,.31,.027,0,.785,-.43,.014)
   break}
 case 'plinth':case 'glass':{
   const showcase=a.shape==='glass'
   const h=showcase?.242:.676
   C('받침',black,.922,.028,.922,0,.014,0)
   C('원형 본체',base,1,h-.02,1,0,h/2+.01,0)
   band('상단 몰딩',showcase?base:ivory,h,.495,.006)
   C('상판',ivory,.985,.017,.985,0,h+.006,0)
   if(showcase){
     part('투명 커버',glass,new T.CylinderGeometry(.493,.493,.691,seg,1,true),0,.591)
     for(const s of signs)for(const k of signs)C('세로 프레임',steel,.01,.695,.01,s*.345,.591,k*.345)
     C('상부 캡',trim,1,.071,1,0,.966,0)
     C('조명',light,.952,.008,.952,0,.926,0)
     C('중앙 지주',steel,.023,.69,.023,0,.59,0)
     for(const s of signs){
       pipe('행거',steel,[[0,.891,0],[0,.891,s*.205]],.012)
       pipe('옷걸이',steel,[[0,.888,s*.205],[0,.823,s*.205],[-.18,.775,s*.205],[.18,.775,s*.205],[0,.823,s*.205]],.008)
       const cloth=s>0?ivory:black
       const shirt=new T.Shape()
       const outline=[[-.055,.81],[-.16,.777],[-.232,.687],[-.164,.665],[-.14,.696],[-.146,.457],[.146,.457],[.14,.696],[.164,.665],[.232,.687],[.16,.777],[.055,.81],[.037,.786],[0,.778],[-.037,.786]]
       outline.forEach(([x,y],n)=>n?shirt.lineTo(x,y):shirt.moveTo(x,y));shirt.closePath()
       const fabric=new T.ExtrudeGeometry(shirt,{depth:.049,bevelEnabled:true,bevelThickness:.009,bevelSize:.009,bevelSegments:3})
       const attr=fabric.getAttribute('position')
       for(let j=0;j<attr.count;j++){
         const x=attr.getX(j),y=attr.getY(j)
         attr.setZ(j,attr.getZ(j)+(.81-y)*.035*Math.sin(68*x))
       }
       fabric.computeVertexNormals();part('행거 의류',cloth,fabric,0,0,s*.205-.025)
     }
   }else{
     C('상단 단차',trim,.79,.061,.79,0,.72,0)
     C('상품 받침',gold,.408,.045,.408,0,.77,0)
     for(const [x,z] of [[-.096,-.066],[.096,-.066],[0,.091]]){
       C('용기',ivory,.126,.149,.126,x,.866,z)
       C('펌프',steel,.049,.04,.049,x,.959,z)
       B('노즐',ivory,.088,.016,.04,x+.015,.985,z,.006)
     }
   }
   break}
 case 'rack':case 'islandRack':{
   feet(.408,.383,.013)
   const island=a.shape==='islandRack'
   const count=a.levels
   B('하부 받침',black,.93,.046,.88,0,.023,0)
   B('상부 프레임',base,1,.061,1,0,.969,0,.008)
   B('칸막이',base,.957,.913,.044,0,.5,island?0:-.467)
   for(const s of signs){
     if(!island)B('측판',base,.044,.926,1,s*.478,.494,0,.01)
     else for(const q of signs)B('프레임',steel,.026,.93,.031,s*.487,.498,q*.484)
   }
   if(!island){B('하부장',base,.922,.176,.905,0,.126,0);doors(.13,.163,.461,1)}
   const low=island?.054:.218,pitch=(.94-low)/count
   for(let j=0;j<count;j++){
     const y=low+j*pitch
     B('선반',base,.968,.02,.99,0,y,0,.004)
     for(const side of island?signs:[1]){
       B('앞턱',trim,.96,.014,.012,0,y,.494*side)
       if(detail)B('선반 조명',light,.89,.006,.018,0,y+pitch-.013,.358*side)
       if(detail||j%2===0)products(y+.01,.276*side,Math.max(3,Math.min(8,Math.round(i.w/245))),pitch*.79)
     }
   }
   break}
 case 'desk':case 'arch':{
   feet(.40,.356,.016)
   const niche=a.shape==='arch',top=niche?.36:1
   B('하부 걸레받이',black,.93,.048,.87,0,.024,0)
   B('수납 본체',base,.957,top-.088,.898,0,top/2,0,.012)
   B('작업 상판',niche?trim:base,1,.04,1,0,top-.02,0,.012)
   doors(top/2,top-.098,niche?.455:-.455,niche?1:-1)
   if(niche){
     const frame=new T.Shape()
     frame.moveTo(-.5,top);frame.lineTo(-.5,1);frame.lineTo(.5,1);frame.lineTo(.5,top);frame.lineTo(.417,top)
     frame.lineTo(.417,.693);frame.absellipse(0,.693,.417,.235,0,Math.PI,false,0);frame.lineTo(-.417,top);frame.closePath()
     part('아치 벽체',base,new T.ExtrudeGeometry(frame,{depth:.772,bevelEnabled:false,curveSegments:36}),0,0,-.44)
     B('뒷판',base,1,.64,.058,0,.68,-.469)
     B('간접조명',light,.81,.009,.024,0,top+.004,-.392)
     for(const s of signs)C('상품',ivory,.095,.083,.167,s*.269,.403,.076)
   }else{
     B('전면 패널',trim,.91,.701,.017,0,.5,.455,.012)
     B('전면 마감',base,.88,.674,.02,0,.5,.462,.012)
     B('하단 조명',light,.87,.009,.022,0,.051,.441)
   }
   break}
 case 'booth':case 'gate':{
   const room=a.shape==='booth'
   for(const s of signs){
     B('받침판',trim,.175,.031,1,s*.412,.016,0,.005)
     if(room)B('측벽',base,.077,.948,.981,s*.453,.504,0,.007)
     else{
       C('기둥',base,.138,.88,.54,s*.412,.465,0)
       for(const y of [.078,.877])B('기둥 몰딩',ivory,.171,.08,.65,s*.412,y,0,.006)
     }
   }
   B('상부 간판',base,1,.087,room?1:.65,0,.956,0,.009)
   B('간판 프레임',trim,.932,.015,.037,0,.915,room?.481:.31)
   if(room){
     B('후면 벽',base,.863,.94,.045,0,.47,-.47)
     B('바닥',black,.876,.021,1,0,.011,0)
     B('벤치',trim,.824,.194,.297,0,.117,-.265,.023)
     B('천장 조명',light,.733,.013,.25,0,.903,.046)
     for(let j=0;j<11;j++)C('커튼 주름',j%2?ivory:base,.046,.821,.092,.023+j*.04,.499,.32)
   }
   break}
 case 'board':{
   B('하부 받침',black,.964,.031,1,0,.015,0,.006)
   const lower=.09+Math.max(0,.64-i.w/i.h)*.6
   B('사인 프레임',trim,1,1-lower,.13,0,(1+lower)/2,.238,.01)
   B('전면 판',base,.963,.977-lower,.032,0,(1+lower)/2,.312,.006)
   for(const s of signs){
     B('뒷면 지주',steel,.031,.898,.079,s*.379,.467,.145)
     pipe('삼각 가새',steel,[[s*.379,.032,-.414],[s*.379,.646,.121]],.016)
     B('고정판',steel,.121,.018,.139,s*.379,.036,-.41,.004)
   }
 }
 }
 if(design){
   const parts=new T.Group()
   if(design.retain)parts.scale.setScalar(.01)
   g.add(parts)
   design.build(fabrication(parts,i,photo,detail,design.base,design.trim,.54+(a.split-.57)*.16))
 }
 // Normalize all parts together. Placement, collision envelope and export use metres.
 g.updateMatrixWorld(true)
 const bounds=new T.Box3()
 g.traverse(o=>{if(o instanceof T.Mesh&&o.name!=="사례 인쇄면")bounds.expandByObject(o,true)})
 const extent=bounds.getSize(new T.Vector3()),center=bounds.getCenter(new T.Vector3())
 if(![extent.x,extent.y,extent.z].every(n=>n>0&&Number.isFinite(n)))throw Error('입체 범위를 확인하세요.')
 g.position.set(-center.x,-bounds.min.y,-center.z)
 root.scale.set(i.w/(1000*extent.x),i.h/(1000*extent.y),i.d/(1000*extent.z))
 return root
}
