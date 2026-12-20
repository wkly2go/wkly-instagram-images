import {editions} from './src/planner/editions.ts'
import {readFileSync} from 'node:fs'
import {defineConfig} from 'vite'
import react from '@vitejs/plugin-react'
// This preview has its own static allowlist. No ERP static assets or routes.
const trialFiles=[
 "app.js",
 "visitor-core.js",
 "market.js",
 "visitor.js",
 "visitor.css",
 "archive-view.js",
 "archive.js",
 "assets/Anton.woff2",
 "assets/Archivo.woff2",
 "assets/Inter-OFL.txt",
 "assets/Inter.ttf",
 "assets/Pretendard-Black.otf",
 "assets/Pretendard-OFL.txt",
 "assets/Pretendard.woff2",
 "assets/anton-OFL.txt",
 "assets/archivo-black-OFL.txt",
 "assets/the-weekly.png",
 "assets/wkly-black.png",
 "catalog.css",
 "catalog.js",
 "content.js",
 "drawing.css",
 "drawing.js",
 "edition.css",
 "engine.js",
 "entry.css",
 "entry.js",
 "estimate.css",
 "estimate.js",
 "feed.css",
 "footer.css",
 "home-search.css",
 "home-search.js",
 "icons/crew.svg",
 "icons/home.svg",
 "icons/inquiry.svg",
 "icons/interview.svg",
 "icons/items.svg",
 "icons/project.svg",
 "icons/schedule.svg",
 "icons/space.svg",
 "icons/studio.svg",
 "icons/trend.svg",
 "identity.js",
 "index.html",
 "map-points.js",
 "maplibre/LICENSE.txt",
 "maplibre/maplibre-gl.css",
 "maplibre/maplibre-gl.js",
 "photo-rules.css",
 "plus.css",
 "popup-map.css",
 "popup-map.js",
 "portal.css",
 "portal.js",
 "signature.css",
 "signature.js",
 "site.css",
 "studio.css",
 "studio.js",
 "three-LICENSE.txt"
]
export default defineConfig({
 publicDir:false,worker:{format:'es'},plugins:[react(),{
  name:'planner-boundaries',
  generateBundle(){
   const profiles=Object.fromEntries(editions.map(({post,w,d,h,title})=>[post,{w,d,h,name:title}]))
   this.emitFile({type:'asset',fileName:'portal/profiles.js',source:'const WKProfiles='+JSON.stringify(profiles)})
   for(const path of trialFiles){
     this.emitFile({type:'asset',fileName:'portal/'+path,source:readFileSync('portal/'+path)})
   }
   for(const name of ['runtime-v122.wasm','runtime-v122.mjs','NOTICE.txt','Apache-2.0.txt','subject-v1-0.bin','depth-v1-0.bin','depth-v1-1.bin']){
     this.emitFile({type:'asset',fileName:'case-ai/'+name,source:readFileSync('public/studio-ai/'+name)})
   }
   this.emitFile({type:'asset',fileName:'case-ai/runtime-license.txt',source:readFileSync('public/studio-runtime-license.txt')})
   this.emitFile({type:'asset',fileName:'404.html',source:'<!doctype html><html lang="ko"><meta charset="utf-8"><title>팝업 기획실</title><a href="/">팝업 기획실로 돌아가기</a></html>'})
   this.emitFile({type:'asset',fileName:'_routes.json',source:JSON.stringify({version:1,include:['/api/planner','/api/popup-feed','/api/visitor-work'],exclude:[]})})
   this.emitFile({type:'asset',fileName:'_headers',source:`/*
  X-Robots-Tag: noindex, nofollow, noarchive
  Referrer-Policy: no-referrer
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
/portal/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self' blob:; frame-ancestors 'none'; connect-src 'self' https://tiles.openfreemap.org; img-src 'self' data: blob: https://cdn.imweb.me https://cdn-optimized.imweb.me https://tiles.openfreemap.org; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'none'
  Cache-Control: no-store
/assets/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; frame-ancestors 'none'; connect-src 'self'; img-src 'self' data: blob: https://cdn.imweb.me; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'self'
/case-ai/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; frame-ancestors 'none'; connect-src 'self'; img-src 'self' data: blob: https://cdn.imweb.me; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'self'
/api/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; frame-ancestors 'none'; connect-src 'self'; img-src 'self' data: blob: https://cdn.imweb.me; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'self'
/404.html
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; frame-ancestors 'none'; connect-src 'self'; img-src 'self' data: blob: https://cdn.imweb.me; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'self'
/
  Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; worker-src 'self'; frame-ancestors 'none'; connect-src 'self'; img-src 'self' data: blob: https://cdn.imweb.me; style-src 'self' 'unsafe-inline'; base-uri 'none'; object-src 'none'; form-action 'self'
  Cache-Control: no-store
`})
  }
 }],build:{rollupOptions:{preserveEntrySignatures:'strict',input:{index:'index.html',visit:'src/planner/visitorRender.ts'},output:{entryFileNames:c=>c.name==='visit'?'portal/visit.js':'assets/[name]-[hash].js'}},target:'es2022',chunkSizeWarningLimit:800}
})
