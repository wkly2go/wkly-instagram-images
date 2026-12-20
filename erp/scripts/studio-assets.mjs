// Public, version-checked weights are packaged at build time. No user photos are sent to inference APIs.
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises'
import {createHash} from 'node:crypto'
const root='public/studio-ai/'
await mkdir(root,{recursive:true})
await copyFile('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.wasm',root+'runtime-v122.wasm')
await copyFile('node_modules/onnxruntime-web/dist/ort-wasm-simd-threaded.mjs',root+'runtime-v122.mjs')
const files=[
 ['subject-v1','https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx','309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8'],
 ['depth-v1','https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx','fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d']
]
for(const [name,url,checksum] of files){
 const parts=name==='subject-v1'?1:2
 const paths=Array.from({length:parts},(_,i)=>root+name+'-'+i+'.bin')
 const digest=bytes=>createHash('sha256').update(bytes).digest('hex')
 try{if(digest(Buffer.concat(await Promise.all(paths.map(p=>readFile(p)))))===checksum)continue}catch{}
 let ok=false
 // Reuse the preview's verified weights first. Network misses fall through to the upstream release.
 if(process.argv.includes('--planner')){
   try{
     const buffers=await Promise.all(paths.map(async file=>{
       const r=await fetch('https://wkly-popup-demo.wkly-erp.pages.dev/case-ai/'+file.slice(root.length),
         {credentials:'omit',redirect:'error',signal:AbortSignal.timeout(20000)})
       if(!r.ok)throw Error('preview asset HTTP '+r.status)
       return Buffer.from(await r.arrayBuffer())
     }))
     if(digest(Buffer.concat(buffers))!==checksum)throw Error('preview asset checksum mismatch')
     for(const [index,file] of paths.entries())await writeFile(file,buffers[index])
     ok=true
   }catch(e){console.warn(name,e.message)}
 }
 for(let k=0;k<2&&!ok;k++)try{
   const r=await fetch(url,{signal:AbortSignal.timeout(40000)})
   if(!r.ok)throw Error('HTTP '+r.status)
   const data=Buffer.from(await r.arrayBuffer())
   if(digest(data)!==checksum)throw Error('weight checksum mismatch')
   for(const [i,path] of paths.entries())await writeFile(path,data.subarray(i*15000000,(i+1)*15000000))
   ok=true
 }catch(e){console.warn(name,e.message)}
 if(!ok&&process.argv.includes('--planner'))throw Error('Missing verified '+name)
 if(!ok)console.warn('Client must download verified weights from the upstream source for',name)
}
await copyFile('node_modules/typescript/LICENSE.txt',root+'Apache-2.0.txt')
await writeFile(root+'NOTICE.txt','Depth Anything V2 Small, Apache 2.0 (Depth Anything Authors)\nhttps://huggingface.co/onnx-community/depth-anything-v2-small\nU-2-Net small, Apache 2.0 (Xuebin Qin et al.)\nhttps://github.com/xuebinqin/U-2-Net\nONNX conversion from https://github.com/danielgatis/rembg\nModel weights are distributed unchanged, split only for transport.\n')
if(process.argv.includes('--planner'))process.exit(0)
const surfaces=['oak_veneer_01','marble_01','beige_wall_001']
for(const id of surfaces){
 await Promise.all(['diff','nor_gl','rough'].map(async k=>{
  const path=root+id+'-'+k+'.jpg'
  try{if((await readFile(path)).length>1000)return}catch{}
  try{
    const url='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/1k/'+id+'/'+id+'_'+k+'_1k.jpg'
    const res=await fetch(url,{signal:AbortSignal.timeout(15000),headers:{'User-Agent':'Studio3D/1.0 material loader'}})
    if(!res.ok)throw Error('HTTP '+res.status)
    const bytes=new Uint8Array(await res.arrayBuffer())
    if(bytes[0]!==255||bytes[1]!==216)throw Error('invalid texture')
    await writeFile(path,bytes)
  }catch(e){console.warn('Use procedural surface',id,k,e.message)}
 }))
}
await writeFile(root+'surfaces.txt','CC0 textures from Poly Haven\n'+surfaces.map(id=>'https://polyhaven.com/a/'+id).join('\n'))
