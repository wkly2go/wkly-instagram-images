import {readFileSync} from 'node:fs'
import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
// This preview has its own static allowlist. No ERP static assets or routes.
export default defineConfig({
 publicDir:false,worker:{format:'es'},plugins:[react(),{
  name:'planner-boundaries',
  generateBundle(){
   for(const name of ['runtime-v122.wasm','runtime-v122.mjs','NOTICE.txt','Apache-2.0.txt','subject-v1-0.bin','depth-v1-0.bin','depth-v1-1.bin']){
     this.emitFile({type:'asset',fileName:'case-ai/'+name,source:readFileSync('public/studio-ai/'+name)})
   }
   this.emitFile({type:'asset',fileName:'case-ai/runtime-license.txt',source:readFileSync('public/studio-runtime-license.txt')})
   this.emitFile({type:'asset',fileName:'404.html',source:'<!doctype html><html lang="ko"><meta charset="utf-8"><title>팝업 기획실</title><a href="/">팝업 기획실로 돌아가기</a></html>'})
   this.emitFile({type:'asset',fileName:'_routes.json',source:JSON.stringify({version:1,include:['/api/planner','/api/popup-feed'],exclude:[]})})
   this.emitFile({type:'asset',fileName:'_headers',source:`/*
  X-Robots-Tag: noindex, nofollow, noarchive
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; frame-ancestors 'none'; connect-src 'self'; img-src 'self' data: blob: https://cdn.imweb.me; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'self'
/
  Cache-Control: no-store
`})
  }
 }],build:{target:'es2022',chunkSizeWarningLimit:800}
})
