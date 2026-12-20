// Page mastheads reuse the same colour, object, and title across related routes.
function searchArtwork(){
 return `<svg class="searchArt" aria-hidden="true" viewBox="0 0 356 210" fill="none" stroke="#101010" stroke-width="5" stroke-linejoin="round" stroke-linecap="round">
 <path d="M29 112C-26 176 70 208 164 170S342 52 323 34C291 0 144 36 66 85" stroke-width="3.5" stroke-dasharray="10 10"/>
 <path d="M49 92l12 3 9-12M58 68l-8-21m24 9 3-15M43 81 24 70"/>
 <g transform="rotate(9 176 107)"><path fill="#111" d="M197 118l22-26 88 59q10 9-2 25t-24 9Z"/>
 <path fill="#B0A3FF" d="M199 108l22-24 89 59q8 8-3 24t-25 10Z"/><path d="M283 173q-4-15 21-33M246 147l20-29M269 132l13 9" stroke-width="4"/>
 <circle cx="164" cy="92" r="78" fill="#111"/><circle cx="160" cy="85" r="77" fill="#B0A3FF"/><circle cx="160" cy="85" r="58" fill="#FAFBEE"/>
 <path d="M110 87Q155 23 211 82Q164 145 110 87Z" fill="#fff"/><circle cx="160" cy="85" r="24" fill="#111"/><circle cx="169" cy="75" r="7" fill="#fff" stroke="none"/>
 <path d="M122 53l11-10m-15 15-6 8m85 46-14 11" stroke-width="6" stroke="white"/></g>
 <path fill="white" d="M264 24l6 24 24 7-24 7-6 24-7-24-24-7 24-7ZM76 137l6 19 20 7-20 5-6 22-6-22-19-5 19-7Z"/>
 <path fill="#2CECBD" d="M14 125l32 6-12 7-4 16Z"/><path d="M302 97h20m-10-10v20M185 164l-6 25m18-20 9 16"/>
 </svg>`
}
function signatureArt(k){return `<div class="artCluster" aria-hidden="true"><svg viewBox="0 0 240 132" stroke="#111" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" fill="none">
 <ellipse cx="120" cy="69" rx="107" ry="32" transform="rotate(-16 120 69)" stroke-width="3" stroke-dasharray="8 6"/>
 <path d="M49 22l4 14 13 5-13 4-4 14-5-14-14-4 14-5Z" fill="#fff"/>
 <path d="M180 75l7 19 19 6-19 6-7 20-6-20-20-6 20-6Z" fill="#FF502B"/>
 <path d="M168 29l9-17m4 21 15-9m-10 18 18-2M50 85l-13 14m21-8-3 18m39-6-9 9" />
 </svg>${sticker(k,'heroObject')}</div>`}
function decorateMast(){
 const main=document.querySelector('#main');if(!main)return
 let fam=familyOf(page)
 if(page==='home'){main.querySelector('.duo').dataset.mast='home';return}
 const first=main.querySelector('.guidePlus .introLine,.heading,.labHead,.helpTop,.crumb,.formlayout.subscribe .statement,.finished')
 if(!first)return
 first.classList.add('signature');first.dataset.mast=fam
 if(first.matches('.introLine')){first.querySelector('.inkZone')?.remove();first.insertAdjacentHTML('beforeend',signatureArt(fam))}
 else if(first.matches('.labHead')){
   first.classList.add('compactTitle')
   first.querySelector('div:first-child .object')?.remove()
   first.firstElementChild.insertAdjacentHTML('afterbegin',signatureArt(fam))
 }else if(first.matches('.crumb')){
   first.innerHTML=`<div class="pathline">${first.innerHTML}</div>${signatureArt(fam)}`
 }else if(first.matches('.heading,.helpTop')){
   first.querySelector('.object')?.remove()
   first.insertAdjacentHTML('beforeend',signatureArt(fam))
 }else if(first.matches('.statement')){
   first.querySelector('em .object')?.remove()
   first.querySelector('em')?.insertAdjacentHTML('afterend',signatureArt(fam))
 }else if(first.matches('.finished')){
   first.querySelector('b')?.remove()
   first.insertAdjacentHTML('afterbegin',signatureArt(fam))
 }
}


function applyFeed(){
 const line=document.querySelector('#main .introLine em,#main .leadA')
 if(line&&!line.querySelector('.feedCheck'))line.insertAdjacentHTML('beforeend','<i class="feedCheck" aria-hidden="true"></i>')
}
