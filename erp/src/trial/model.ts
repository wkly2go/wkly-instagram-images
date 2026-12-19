import {sculpt} from './sculpt'
import * as T from 'three'
import type {PlanItem} from '../lib/designPlan'
import {Kit} from '../lib/designPlan3dParts'
import {materialOf} from './catalog'
import {seeded} from '../lib/designPlan3dTex'

export function buildDisplay(it:PlanItem,w:number,d:number,h:number){
  if(it.fixture?.scan)return sculpt(it,w,d,h)
  const k=new Kit(), f=materialOf(it)
  const surface=k.mat(f.color,{rough:f.rough,metal:f.metal,name:f.name})
  if (f.id==='oak' && typeof document!=='undefined'){
    const c=document.createElement('canvas');c.width=512;c.height=512
    const x=c.getContext('2d')!,rand=seeded(165)
    x.fillStyle='#fff8ea';x.fillRect(0,0,512,512)
    for(let i=0;i<2800;i++){
      x.beginPath();const j=rand()*520-4
      for(let v=0;v<=512;v+=8)x.lineTo(j+1.9*Math.sin(v/92+j/44)+.62*Math.sin(v/66+j/9)+rand()*.52,v)
      x.lineWidth=rand()*.95;x.strokeStyle='rgba(98,55,18,'+rand()*.24+')';x.stroke()
    }
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;surface.map=tex
    surface.addEventListener('dispose',()=>tex.dispose())
  }
  const dark=k.mat('#302f2c',{metal:.46,rough:.43}),brass=k.mat('#c7a672',{metal:.8,rough:.3}),metal=k.mat('#c4c0b8',{metal:.87,rough:.32})
  const white=k.mat('#f7eee1',{rough:.39}), ivory=k.mat('#f3e4cf',{rough:.58})
  const printed=(base:string,ink:string,large:boolean)=>{
    const mat=k.mat(base,{rough:.57})
    if(typeof document==='undefined'||mat.map)return mat
    const c=document.createElement('canvas')
    c.width=c.height=large?1024:256
    const ctx=c.getContext('2d')!
    ctx.scale(c.width/1000,c.width/1000)
    ctx.fillStyle=base;ctx.fillRect(0,0,1000,1000)
    ctx.fillStyle=ink;ctx.strokeStyle=ink;ctx.textAlign='center'
    ctx.lineWidth=large?4:7
    if(large){
      for(let i=0;i<3;i++){
        const radius=75-i*23
        ctx.beginPath();ctx.moveTo(500-radius,439);ctx.arc(500,362,radius,Math.PI,Math.PI*2);ctx.lineTo(500+radius,439);ctx.stroke()
      }
    }else ctx.strokeRect(35,35,930,930)
    ctx.font=large?'54px Georgia,serif':'120px Georgia,serif'
    ctx.fillText(large?'A R T E R I O R':'STUDIO',500,large?555:480)
    ctx.font=large?'19px sans-serif':'52px sans-serif'
    ctx.fillText(large?'S T U D I O   /   S E O U L':'N°   01',500,large?610:660)
    const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace
    mat.color.set('#ffffff');mat.map=tex;mat.addEventListener('dispose',()=>tex.dispose())
    return mat
  }
  const label=printed('#f9f0df','#2e2116',false)
  const light=k.mat('#ffeac4',{glow:4.4}), q=Math.min(.02,w*.03,d*.05,h*.025)
  const bottle=(x:number,y:number,z:number,s=1)=>{
    const m=k.mat(x>0?'#683b1e':'#94572b',{rough:.125,metal:.3})
    k.box(.063*s,.093*s,.044*s,x,y,z,m,.007*s)
    k.box(.045*s,.051*s,.002*s,x,y+.022*s,z+.022*s,label)
    k.cyl(.014*s,.014*s,.014*s,x,y+.093*s,z,brass)
    k.cyl(.023*s,.023*s,.026*s,x,y+.106*s,z,dark,{seg:40})
    k.cyl(.0231*s,.0231*s,.003*s,x,y+.106*s,z,brass,{seg:40})
  }
  const base=(r:number,y:number,t:number,m:T.Material)=>k.cyl(w*r/2,w*r/2,t,0,y,0,m,{sz:d/w,seg:96})
  const casework=(H:number)=>{
    k.box(.92*w,H*.1,d*.88,0,0,0,dark)
    k.box(w,H*.87,d*.96,0,H*.1,-d*.015,surface,.008)
    k.box(w,H*.03,d,0,H*.97,0,ivory,.004)
    k.box(w*.92,.009,d*.02,0,H*.094,d*.439,light)
  }
  switch(it.fixture?.model){
    case 'arch':{
      const H=h*.39,r=Math.min(.45*w,.27*h),cy=h-r-.04*h
      casework(H)
      for(let i=0;i<2;i++)k.box(w*.498,H*.855,d*.035,(i-.5)*w*.5,H*.106,d*.48,k.mat('#957b66',{metal:.48,rough:.4}),.004)
      k.box(w,h-H,d*.18,0,H,-.41*d,surface,.012)
      const path=new T.Path();path.moveTo(-r,H);path.lineTo(-r,cy);path.absarc(0,cy,r,Math.PI,0,true);path.lineTo(r,H)
      const curve=new T.CatmullRomCurve3(path.getPoints(48).map(p=>new T.Vector3(p.x,p.y,0)))
      k.put(new T.TubeGeometry(curve,144,Math.min(.012,q),10,false),light,0,0,-.26*d)
      k.put(new T.TubeGeometry(curve,144,Math.min(.018,q),10,false),brass,0,0,-.29*d)
      const inset=new T.Shape();inset.moveTo(-r,H);inset.lineTo(-r,cy);inset.absarc(0,cy,r,Math.PI,0,true);inset.lineTo(r,H);inset.closePath()
      const plate=new T.ShapeGeometry(inset,48),pos=plate.attributes.position
      for(let i=0;i<pos.count;i++)plate.attributes.uv.setXY(i,.5+pos.getX(i)/(2*r),(pos.getY(i)-H)/(cy+r-H))
      k.put(plate,printed('#46352c','#ead6a2',true),0,0,-d*.3)
      for(const sign of [-1,1])k.box(.008,.18,.012,.026*sign,H*.58,d*.499,brass,.002)
      for(let i=-2;i<=2;i++)bottle(i*w*.145,H,d*.16,Math.min(w*.77,h*.5))
      break
    }
    case 'island':
      base(.90,0,.04*h,brass);base(1,.04*h,.9*h,surface);base(1,.94*h,h*.018,brass)
      base(.68,h*.958,h*.042,ivory);bottle(0,h,0,Math.min(w,d)*1.9);break
    case 'rail':{
      const H=h*.19
      base(.94,0,H*.065,dark);base(1,H*.065,H*.92,surface);base(1,H*.985,H*.015,white)
      for(const s of [-1,1])k.cyl(q,q,h-H,s*w*.38,H,0,metal)
      k.cyl(q,q,w*.76,0,h-q-w*.38,0,metal).rotation.z=Math.PI/2
      break
    }
    case 'shelf':
      for(const x of [-1,1])for(const z of [-1,1]) k.box(q*1.25,h,q*1.25,x*(w/2-q),0,z*(d/2-q),metal,.003)
      for(let i=0;i<4;i++){
        const y=h*(.055+i*.265)
        k.box(w,q*1.55,d,0,y,0,surface,.004)
        k.box(w,q*.65,q,0,y-q*.65,d/2-q,metal)
        for(let j=-2;j<=2;j++)bottle(j*.155*w,y+q*1.55,0,Math.min(1.26,w*1.1,h*1.1))
      }break
    case 'counter':
      casework(h)
      for(let i=1;i<5;i++)k.box(.004,h*.85,.004,(i/5-.5)*w,h*.11,d*.467,brass)
      for(let i=0;i<24;i++){
        for(const sign of [-1,1])k.box(w*.0075,h*.845,.018,sign*w*(.21+i*.0122),h*.104,d*.471,surface,.004)
      }
      k.box(.98*w,.008,.012,0,h*.115,d*.47,brass)
      k.box(w*.985,.012,.012,0,h*.941,d*.473,light)
      for(let i=-2;i<=2;i++){
        k.box(w*.125,.04,d*.43,i*w*.175,h,0,ivory,.007)
        bottle(i*w*.175,h+.04,0,Math.min(w*.69,1.15))
      }break
    case 'sign':
      k.box(w,q*2,d,0,0,0,surface,.005)
      k.box(w,h-q*2,q*2,0,q*2,0,surface,.005)
      k.box(w*.9,h*.91,q,0,h*.055,q*2,ivory)
      for(let i=0;i<6;i++)k.box(w*(i===0?.59:.36),h*(i===0?.033:.009),.003,0,h*(.72-.067*i),q*2.56,dark)
      break
  }
  k.body.userData.size=[w,h,d]
  return k
}
