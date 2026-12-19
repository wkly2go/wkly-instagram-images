import * as ort from 'onnxruntime-web/wasm'
ort.env.wasm.numThreads=1
ort.env.wasm.proxy=false
type Net=ort.InferenceSession
let ready:Promise<Net[]>|undefined
async function init(root:string,binary?:Record<string,ArrayBuffer>){
  async function get(file:string){
    if(binary?.[file])return new Uint8Array(binary[file])
    const res=await fetch(root+file,{credentials:'omit',signal:AbortSignal.timeout(45000)})
    if(!res.ok||res.headers.get('content-type')?.includes('html'))throw Error('모델을 받지 못했습니다.')
    return new Uint8Array(await res.arrayBuffer())
  }
  async function weights(id:string,n:number,url:string,hash:string){
    let data:Uint8Array
    try{
      const parts=await Promise.all(Array.from({length:n},(_,i)=>get(id+'-v1-'+i+'.bin')))
      data=new Uint8Array(parts.reduce((s,p)=>s+p.length,0))
      let offset=0;for(const p of parts){data.set(p,offset);offset+=p.length}
    }catch{
      const r=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(45000)})
      if(!r.ok)throw Error('모델을 불러오지 못했습니다.')
      data=new Uint8Array(await r.arrayBuffer())
    }
    const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',data.buffer as ArrayBuffer))
    if(Array.from(digest,x=>x.toString(16).padStart(2,'0')).join('')!==hash)throw Error('모델 버전을 확인할 수 없습니다.')
    return data
  }
  const [runtime,subject,depth]=await Promise.all([
    get('runtime-v122.wasm'),
    weights('subject',1,'https://github.com/danielgatis/rembg/releases/download/v0.0.0/u2netp.onnx','309c8469258dda742793dce0ebea8e6dd393174f89934733ecc8b14c76f4ddd8'),
    weights('depth',2,'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_quantized.onnx','fcf51f1b230362b28690bb9d1809bf0431f29cad20534e3f589bd7285547f20d')
  ])
  ort.env.wasm.wasmBinary=runtime
  ort.env.wasm.wasmPaths={mjs:binary?URL.createObjectURL(new Blob([binary['runtime-v122.mjs']],{type:'text/javascript'})):root+'runtime-v122.mjs'}
  const create=(data:Uint8Array)=>ort.InferenceSession.create(data,{executionProviders:['wasm'],graphOptimizationLevel:'all'})
  return [await create(subject),await create(depth)]
}
async function predict(net:Net,pixels:ImageData,size:number,mask:boolean){
  const {data,width:w,height:h}=pixels,mean=[.485,.456,.406],std=[.229,.224,.225]
  const W=mask?size:Math.max(14,Math.round(size/14*w/Math.max(w,h))*14)
  const H=mask?size:Math.max(14,Math.round(size/14*h/Math.max(w,h))*14)
  const values=new Float32Array(W*H*3)
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const pos=(Math.floor((y+.5)/H*h)*w+Math.floor((x+.5)/W*w))*4
    for(let i=0;i<3;i++)values[i*W*H+y*W+x]=(data[pos+i]/255-mean[i])/std[i]
  }
  const input=new ort.Tensor('float32',values,[1,3,H,W])
  const key=net.outputNames[0]
  const result=(await net.run({[net.inputNames[0]]:input},[key]))[key]
  const raw=result.data as Float32Array, map=new Uint8Array(w*h)
  let lo=Infinity,hi=-Infinity
  for(const n of raw){lo=Math.min(lo,n);hi=Math.max(hi,n)}
  const mw=result.dims.at(-1)!,mh=result.dims.at(-2)!
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const v=raw[Math.floor((y+.5)*mh/h)*mw+Math.floor((x+.5)*mw/w)]
    map[y*w+x]=Math.round((v-lo)/Math.max(1e-6,hi-lo)*255)
  }
  input.dispose();result.dispose()
  return map
}
let queue=Promise.resolve()
self.onmessage=({data})=>{
 queue=queue.then(async()=>{
  const {id,pixels,root,binary}=data,notify=(step:string)=>self.postMessage({id,step})
  try{
    if(!ready){notify('분석 모델 불러오는 중 · 처음 약 43MB');ready=init(root,binary)}
    const [subject,depth]=await ready
    notify('집기 윤곽 찾는 중')
    const mask=await predict(subject,pixels,320,true)
    notify('상대 깊이와 입체 형상 계산 중')
    const z=await predict(depth,pixels,308,false)
    self.postMessage({id,mask,z})
  }catch(e){ready=undefined;console.warn('photo inference',String(e));self.postMessage({id,error:true})}
 })
}
