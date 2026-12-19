import * as T from 'three'
export type LightRig='day'|'dusk'|'soft'
const sets=['oak_veneer_01','marble_01','beige_wall_001'] as const
// The working scene keeps its lightweight maps. These maps are loaded only when a still is requested.
export async function dress(scene:T.Scene,owned:Set<T.Texture>,stale:()=>boolean){
 let missing=0
 const loaded=await Promise.all(sets.map(async(id,i)=>{
   const maps=await Promise.all(['diff','rough','nor_gl'].map(async channel=>{
     const filename=id+'-'+channel+'.jpg'
     const files=(globalThis as typeof globalThis&{studioSurfaces?:Record<string,string>}).studioSurfaces
     try{
       const t=await new T.TextureLoader().loadAsync(files?.[filename]??'/studio-ai/'+filename)
       if(stale()){t.dispose();return null}
       t.wrapS=t.wrapT=T.RepeatWrapping
       t.colorSpace=channel==='diff'?T.SRGBColorSpace:T.NoColorSpace
       t.anisotropy=4
       if(i===1)t.repeat.set(.77,.77)
       if(i===2)t.repeat.set(1.35,1.35)
       owned.add(t);return t
     }catch{missing++;return null}
   }))
   return {color:maps[0],rough:maps[1],normal:maps[2]}
 }))
 if(stale())return 0
 const seen=new Set<T.MeshStandardMaterial>()
 scene.traverse(o=>{
   if(!(o instanceof T.Mesh)||!(o.material instanceof T.MeshStandardMaterial))return
   const m=o.material
   if(seen.has(m))return
   seen.add(m)
   const name=m.name
   const index=/오크|oak/i.test(name)?0:/석재|대리석|marble/i.test(name)?1:/아이보리|도장|페인트|^PT-/i.test(name)?2:-1
   if(index<0)return
   const p=loaded[index]
   if(index===0&&p.color){m.map=p.color;m.color.set('#f7ecdf');m.roughness=.59}
   if(index===1&&p.color){m.map=p.color;m.color.set('#f3f5ff');m.roughness=.52}
   if(index===2)m.roughness=.89
   if(p.normal){m.normalMap=p.normal;m.normalScale.setScalar([.4,.35,.15][index])}
   if(p.rough)m.roughnessMap=p.rough
   m.needsUpdate=true
 })
 return missing
}
// Glass objects, polished metal and fine trim react to the same lights as the walls.
export function polish(scene:T.Scene,owned:Set<T.Material>){
 const glass=new Map<T.MeshStandardMaterial,T.MeshPhysicalMaterial>()
 scene.traverse(o=>{
   if(!(o instanceof T.Mesh)||!(o.material instanceof T.MeshStandardMaterial))return
   const m=o.material,col=m.color.getHexString()
   if(m.transparent&&m.opacity<.5){
      o.castShadow=false;m.opacity=.115
   }
   if(['683b1e','94572b'].includes(col)){
     let physical=glass.get(m)
     if(!physical){
       physical=new T.MeshPhysicalMaterial({color:col==='683b1e'?'#bb7137':'#de9954',transmission:.29,ior:1.51,roughness:.095,metalness:0,clearcoat:1,clearcoatRoughness:.055,thickness:.026,attenuationDistance:.26,attenuationColor:new T.Color('#8d461b')})
       glass.set(m,physical);owned.add(physical)
     }
     o.material=physical
   }
   if(col==='c7a672'){m.roughness=.245;m.metalness=.89}
   if(col==='f3e4cf'){m.roughness=.29}
   if(m.emissiveIntensity===4.4)m.emissiveIntensity=6.8
 })
}

// Filter in display space. Bright samples can be many times over white in
// the linear path-tracing buffer, especially around glazing and emitters.
export function finishFrame(){
 return new T.ShaderMaterial({
   blending:T.NoBlending,depthTest:false,depthWrite:false,
   uniforms:{image:{value:null},noise:{value:.07}},
   vertexShader:`
     varying vec2 tc;
     void main(){tc=uv;gl_Position=vec4(position.xy,0.,1.);}
   `,
   fragmentShader:`
     varying vec2 tc;
     uniform sampler2D image;
     uniform float noise;
     vec3 sampleAt(vec2 offset){
       vec3 c=texture2D(image,tc+offset/vec2(textureSize(image,0))).rgb;
       #ifdef TONE_MAPPING
         c=toneMapping(c);
       #endif
       return sqrt(clamp(c,0.,1.));
     }
     void main(){
       vec3 center=sampleAt(vec2(0.));
       vec3 lo=vec3(1.),hi=vec3(0.);
       for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
         if(x==0 && y==0)continue;
         vec3 c=sampleAt(vec2(x,y));
         lo=min(lo,c);hi=max(hi,c);
       }
       // Remove isolated hot pixels, while retaining highlights along edges.
       center=clamp(center,lo-.022,hi+.022);
       float wsum=0.;
       vec3 sum=vec3(0.);
       for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){
         vec2 stepXY=vec2(x,y);
         vec3 c=(x==0 && y==0)?center:sampleAt(stepXY);
         vec3 delta=(c-center)/noise;
         float w=exp(-.34*dot(stepXY,stepXY)-.17*dot(delta,delta));
         sum+=w*c;wsum+=w;
       }
       vec3 result=sum/wsum;
       gl_FragColor=vec4(result*result,1.);
       #include <colorspace_fragment>
     }
   `,
 })
}
