import * as T from 'three'
import type {Floor} from './geometry.ts'
import {materialStudy} from './survey.ts'

// Estimate broad highlights, floor bounce and dominant light direction from
// the selected still. Work in linear light. A still cannot supply a full HDRI.
function add(c:T.Color,b:T.Color,s:number){c.r+=b.r*s;c.g+=b.g*s;c.b+=b.b*s}
const clamp=(x:number,a:number,b:number)=>Math.max(a,Math.min(b,x))
export function meter(data:Uint8ClampedArray,w:number,h:number){
 let total=0,dx=0,weight=0,peak=0
 const tint=new T.Color(0,0,0),ground=new T.Color(0,0,0)
 let count=0
 const texels:T.Color[]=[]
 for(let j=0;j<w*h;j++){
   const u=(j%w+.5)/w,y=Math.floor(j/w)/h
   const p=new T.Color().setRGB(data[4*j]/255,data[4*j+1]/255,data[4*j+2]/255,T.SRGBColorSpace)
   const value=.2126*p.r+.7152*p.g+.0722*p.b
   total+=value;peak=Math.max(peak,value)
   if(y<.72){
     const v=.001+value**4*(1-y)
     dx+=(u-.5)*2*v;weight+=v;add(tint,p,v)
   }
   if(y>.79){ground.add(p);count++}
   texels.push(p.multiplyScalar(.73+value**6*3.9))
 }
 tint.multiplyScalar(1/Math.max(.0001,weight))
 const normalize=(c:T.Color)=>c.multiplyScalar(1/Math.max(.001,c.r,c.g,c.b))
 normalize(tint);normalize(ground.multiplyScalar(1/Math.max(1,count)))
 const mean=total/(w*h)
 return {tint,ground,texels,mean,side:clamp(dx/Math.max(.001,weight)*2.6,-1,1),contrast:clamp(peak-mean,.15,.9)}
}
function sample(img:HTMLImageElement){
 const c=document.createElement('canvas');c.width=128;c.height=80
 const ctx=c.getContext('2d')!
 ctx.drawImage(img,0,0,128,80)
 return meter(ctx.getImageData(0,0,128,80).data,128,80)
}
export function rig(f:Floor,src?:HTMLImageElement,warm=false){
 const study=materialStudy(f),outside=!!f.openAir
 const scan=src?sample(src):undefined
 const side=scan&&Math.abs(scan.side)>.085?scan.side:study.side<0?.72:-.72
 const direction=new T.Vector3(Math.sign(side)*(.48+.63*Math.abs(side)),outside?1.32:1.54,src?-.47:.68).normalize()
 const key=new T.Color(warm?'#ffcd96':outside?'#fff2dc':'#fff6ec')
 const bounce=new T.Color(study.ground||'#d5c7ae').lerp(new T.Color('#fff9ef'),.25)
 if(scan){key.lerp(scan.tint,.45);bounce.lerp(scan.ground,.72)}
 const gain=scan?clamp(.48+Math.sqrt(scan.mean)*.89,.65,1.16):1
 const contrast=scan?.contrast??.55
 const intensity=(outside?2.36:1.56)*gain*(.6+contrast*.68)
 const shadow=(outside?.22:.115)+contrast*(outside?.22:.14)
 // Linear high range lat-long map: surveyed colours, bright openings,
 // overhead strips and broad opposing fill for uncovered viewing angles.
 const w=512,h=256,data=new Uint16Array(w*h*4)
 const sky=new T.Color(outside?(warm?'#ffb784':'#8fbfee'):'#e1ebf9')
 const wall=new T.Color(study.wall||'#ded9ce')
 const rgb=new T.Color(),floorBounce=bounce.clone().multiplyScalar(.35)
 for(let y=0;y<h;y++){
   const lat=Math.PI*((y+.5)/h-.5),up=Math.sin(lat)
   for(let x=0;x<w;x++){
     const a=2*Math.PI*((x+.5)/w-.5),sx=Math.cos(a),sz=Math.sin(a)
     const u=.5+Math.asin(sx)/Math.PI,v=.5-lat/Math.PI
     rgb.copy(wall).multiplyScalar(.48)
     if(scan){
       const col=clamp(Math.floor(u*128),0,127),row=clamp(Math.floor((v-.5)*144+40),0,79)
       rgb.lerp(scan.texels[row*128+col],sz<0?.97:.76)
     }
     if(up<0)rgb.lerp(floorBounce,clamp(-up*1.7,0,1))
     if(outside)rgb.lerp(sky,clamp(up*2,0,1))
     else{
       rgb.lerp(wall,clamp(up-.28,0,.45))
       const spot=up>.69&&Math.abs(Math.sin(5*a))<.092&&up<.95
       if(spot)add(rgb,key,4.2)
     }
     const lightSide=sx*Math.sign(side)
     if(lightSide>.67&&up>-.19&&up<.58&&Math.abs(Math.sin(8*a))>.123){
       const power=(scan?1.32:2.2)*(outside?.45:1)
       add(rgb,key,power)
     }
     if(!outside&&Math.abs(up)<.58&&lightSide<-.4&&lightSide>-.51)add(rgb,sky,1.5)
     const k=(y*w+x)*4
     data[k]=T.DataUtils.toHalfFloat(rgb.r);data[k+1]=T.DataUtils.toHalfFloat(rgb.g)
     data[k+2]=T.DataUtils.toHalfFloat(rgb.b);data[k+3]=15360
   }
 }
 const env=new T.DataTexture(data,w,h,T.RGBAFormat,T.HalfFloatType)
 env.mapping=T.EquirectangularReflectionMapping;env.magFilter=env.minFilter=T.LinearFilter;env.needsUpdate=true
 const sun=new T.DirectionalLight(key,intensity)
 const fill=new T.HemisphereLight(sky,bounce,(outside?.69:.62)*gain)
 return {env,fill,sun,direction,shadow,gain,side}
}

// Variable penumbra shadow catcher for a photograph. Use the orthographic
// shadow depth to estimate how far the casting surface is from the floor.
export function receiver(opacity:number,softness:number){
 const mat=new T.ShadowMaterial({color:'#100e15',opacity,depthWrite:false})
 const width={value:softness}
 mat.onBeforeCompile=shader=>{
   shader.uniforms.penumbra=width
   shader.fragmentShader=shader.fragmentShader.replace('#include <shadowmask_pars_fragment>',`
     uniform float penumbra;
     float getShadowMask(){
       #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
         vec3 q=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;
         if(q.x<0.||q.y<0.||q.x>1.||q.y>1.||q.z>1.)return 1.;
         float angle=6.2831853*fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
         vec2 dir=vec2(cos(angle),sin(angle));
         mat2 rot=mat2(-.73737,.67549,-.67549,-.73737);
         float delta=0.,count=0.;
         for(int j=0;j<12;j++){
           vec2 tc=q.xy+dir*(.002+.029*float(j)/11.);
           float z=unpackRGBAToDepth(texture2D(directionalShadowMap[0],tc));
           if(z<q.z-.00012){delta+=q.z-z;count+=1.;}
           dir=rot*dir;
         }
         float spread=clamp(penumbra*delta/max(count,1.),.001,.055);
         float total=0.;
         for(int j=0;j<28;j++){
           vec2 tc=q.xy+dir*spread*sqrt((float(j)+.5)/28.);
           total+=texture2DCompare(directionalShadowMap[0],tc,q.z-.00012);
           dir=rot*dir;
         }
         return total/28.;
       #else
         return 1.;
       #endif
     }
   `)
 }
 const plane=new T.Mesh(new T.PlaneGeometry(230,230),mat)
 plane.rotation.x=-Math.PI/2;plane.receiveShadow=true;plane.renderOrder=-4
 return {plane,width}
}
