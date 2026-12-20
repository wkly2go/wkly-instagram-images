// Public, VAT-exclusive observations only. Never bundle internal price tables.
// Plate and labor quantities describe a basic indoor fabrication alternative,
// not reverse-engineered structural drawings or a quote from the pictured brand.
const WKMarket=(()=>{
  const timber='https://infill-wood.kr/groups/mdf-general.html'
  const rates={
    m18:{name:'MDF 18T',spec:'1220×2440',unit:'장',rate:19500,source:'영림우드',date:'2026-12-10',url:timber},
    m9:{name:'MDF 9T',spec:'1220×2440',unit:'장',rate:9700,source:'영림우드',date:'2026-12-10',url:timber},
    print:{name:'무광 유포지 출력',spec:'최소 1㎡/장',unit:'㎡',rate:14000,source:'하하팩토리',date:'2026-12-20',url:'https://hahafactory.kr/services/sheet'},
  }
  const dimensions=[1220,2440],kerf=3
  // Best-fit guillotine cuts with 90 degree rotation. Preserve a trace to each object.
  function pack(cuts){
    const sheets=[]
    const sorted=[...cuts].sort((a,b)=>b.w*b.h-a.w*a.h)
    for(const cut of sorted){
      let best
      const fit=(sheet,index)=>{
        for(const [j,slot] of sheet.free.entries())for(const [w,h] of [[cut.w,cut.h],[cut.h,cut.w]]){
          if(w>slot.w||h>slot.h)continue
          const score=slot.w*slot.h-w*h+Math.min(slot.w-w,slot.h-h)
          if(!best||score<best.score)best={index,j,w,h,score}
        }
      }
      sheets.forEach(fit)
      if(!best){
        const sheet={parts:[],free:[{x:0,y:0,w:dimensions[0],h:dimensions[1]}]}
        fit(sheet,sheets.length)
        if(!best)throw Error('판재 분할 검토 필요')
        sheets.push(sheet)
      }
      const {index,j,w,h}=best, sheet=sheets[index]
      const [{x,y,w:sw,h:sh}]=sheet.free.splice(j,1)
      sheet.parts.push({...cut,x,y,w,h})
      const across=sw-w>sh-h
      if(sw>w+kerf)sheet.free.push({x:x+w+kerf,y,w:sw-w-kerf,h:across?sh:h})
      if(sh>h+kerf)sheet.free.push({x,y:y+h+kerf,w:across?w:sw,h:sh-h-kerf})
    }
    return sheets.map(s=>s.parts)
  }
  function recipe(i,n){
    const {w,d,h,k,postId}=i
    if(![w,d,h].every(v=>Number.isSafeInteger(v)&&v>=100&&v<=6000))throw Error('규격 확인 필요')
    const parts=[],prints=[],pending=[]
    function panel(sku,label,x,y,count=1){
      if(Math.min(x,y)>1220||Math.max(x,y)>2440){
        const grid=[[1220,2440],[2440,1220]].map(([a,b])=>[Math.ceil(x/a),Math.ceil(y/b)])
          .sort(([a,b],[c,d])=>a*b-c*d)[0]
        const [nx,ny]=grid
        pending.push(label+' 분할 이음 가공')
        for(let u=0;u<nx;u++)for(let v=0;v<ny;v++){
          const a=Math.floor((u+1)*x/nx)-Math.floor(u*x/nx)
          const b=Math.floor((v+1)*y/ny)-Math.floor(v*y/ny)
          panel(sku,label+' ('+(u*ny+v+1)+'/'+nx*ny+')',a,b,count)
        }
        return
      }
      for(let j=0;j<count;j++)parts.push({sku,label,w:x,h:y,n})
    }
    function graphic(x,y){
      // Separately priced files. The supplier's minimum is per print.
      prints.push({n,w:x,h:y,area:Math.max(1,Math.ceil(x*y/10000)/100)})
    }
    const top=(qty=1)=>panel('m18','상하판',w,d,qty)
    const sides=()=>panel('m18','측판',d,h-36,2)
    const back=()=>panel('m9','후판',w,h)
    if(['외부파사드','옥외광고'].includes(i.tag)){
      pending.push('옥외용 구조·소재·시공 견적')
      return {n,postId,k,w,d,h,parts,prints,pending}
    }
    switch(k){
      case 'sign':
        panel('m18','받침',w,d);panel('m18','안내판',w,h-18);graphic(w,h-18);break
      case 'desk':case 'info':
        if(postId===175262973){
          const baseHeight=Math.round(h*.42),tier=Math.round(h*.13)
          top(2);panel('m18','하부 측판·지지판',d,baseHeight-36,4)
          panel('m9','하부 전면',w,baseHeight-36);graphic(w,baseHeight-36)
          panel('m18','진열 단',w,Math.round(d*.46))
          panel('m9','단차 전면',w,tier)
          panel('m9','상단 사인',Math.round(w*.53),Math.round(h*.22))
          graphic(Math.round(w*.53),Math.round(h*.22))
          pending.push('조형물과 사인 지주');break
        }
        top(2);sides();panel('m18','중간 지지판',d,h-36,Math.max(0,Math.ceil(w/900)-1))
        panel('m9','전면판',w,h-36);graphic(w,h-36)
        break
      case 'shelf':case 'arch':
        top(2);sides();back();panel('m18','선반',w-36,d,3)
        if(k==='arch')pending.push('곡면 가공')
        break
      case 'island':
        top(2);panel('m18','내부 지지판',Math.min(w,d)-36,h-36,2);pending.push('원형 가공과 곡면 마감');break
      case 'event':case 'photo':
        if(postId===175262986){
          const booth=Math.round(h*.84)
          top(2);panel('m18','측판',d,booth-36,2);panel('m9','후판',w,booth)
          panel('m9','조작부 전면',Math.round(w*.35),Math.round(h*.63))
          graphic(Math.round(w*.35),Math.round(h*.63))
        }else{top(2);sides();back()}
        if(postId===175262986){graphic(w,Math.round(h*.1));pending.push('촬영 장비·커튼·조작부')}
        else {graphic(w,h);pending.push('장비 및 지지 구조')}
        break
      case 'rail':pending.push('금속 프레임·행거 및 부속');break
      default:pending.push('주문 제작')
    }
    return {n,postId,k,w,d,h,parts,prints,pending}
  }
  const day=()=>new Date(Date.now()+9*3600000).toISOString().slice(0,10)
  function calculate(rows,options={}){
    const {asOf=day(),book=rates}=options
    if(!Array.isArray(rows)||rows.length>36)throw Error('배치 수량 확인 필요')
    const items=rows.map((r,i)=>recipe(r,i+1))
    const parts=items.flatMap(t=>t.parts),prints=items.flatMap(t=>t.prints)
    const sheets={m18:pack(parts.filter(p=>p.sku==='m18')),m9:pack(parts.filter(p=>p.sku==='m9'))}
    const units=items.filter(i=>i.parts.length).length
    const qty={m18:sheets.m18.length,m9:sheets.m9.length,
      print:Math.round(prints.reduce((s,x)=>s+x.area,0)*100)/100}
    const lines=[],pending=items.flatMap(x=>x.pending.map(msg=>x.n+'번 '+msg))
    for(const [key,value] of Object.entries(qty)){
      if(!value)continue
      const base=rates[key],r=book[key]
      const age=(Date.parse(asOf)-Date.parse(r?.date))/86400000
      const ok=r&&r.unit===base.unit&&r.spec===base.spec&&Number.isFinite(r.rate)&&r.rate>0&&r.rate<1e8&&
        age>=0&&age<=90&&r.source
      if(!ok){pending.push(base.name+' 단가 재확인');continue}
      lines.push({key,name:base.name,qty:value,unit:base.unit,rate:r.rate,amount:Math.round(value*r.rate),date:r.date,source:r.source,url:r.url})
    }
    const materials=lines.reduce((s,r)=>s+r.amount,0)
    const work=options.work
    const age=(Date.parse(asOf)-Date.parse(work?.asOf))/86400000
    const priced=units>0&&units===items.length&&work&&age>=0&&age<=90&&Number.isSafeInteger(work.amount)&&work.amount>0&&work.amount<1e9
    const full=priced&&work.scope==='indoor-basic'
    const basis=full?'목공·도장 각 1공수, 설치·철거 각 1회, 왕복 운송 1식':'설치·철거 각 1회'
    if(priced)lines.push({key:'work',name:full?'제작·도장·시공·운송':'설치·철거 인력',qty:1,unit:'식',rate:work.amount,amount:work.amount,
      date:full?work.oldest+' ~ '+work.asOf:work.asOf,source:'유사 현장 실행자료 환산'+(work.source==='snapshot'?' · 12월 20일 확인분 (자동 갱신 대기)':work.source==='server'?' · 서버 확인 '+work.checked:''),url:''})
    else if(units)pending.push('현장 설치·철거 인력')
    if(units&&!full)pending.push('공장 제작 목공 노임','도장·마감 및 운송')
    if(full)pending.push('도료·특수 마감','실제 제작 공수·운송 차량 규격 확인')
    const subtotal=materials+(priced?work.amount:0),vat=Math.round(materials*.1)
    return {asOf,items,sheets,prints,units,lines,materials,subtotal,vat,total:subtotal+vat,pending,
      work:priced?work:null,full,basis,excluded:'부자재, 전기, 폐기물 처리, 대관, 운영 및 업체 경비·이윤'}
  }
  function csv(q){
    const table=[
      ['팝업 제작비 산출 근거',q.asOf,'계획용 직접비 · 원'],
      ['공종','규격','수량','단위','단가','금액','출처','기준일 또는 확인일','원문'],
      ...q.lines.map(l=>[l.name,rates[l.key]?.spec||q.basis,l.qty,l.unit,l.rate,l.amount,l.source,l.date,l.url]),
      ['직접비 소계',q.lines.length?q.subtotal:'미산정'],['자재·출력 부가세 가정 10%',q.lines.length?q.vat:'미산정'],
      ['산정분 합계',q.lines.length?q.total:'미산정'],['미포함',q.excluded],...q.pending.map(s=>['별도 확인',s]),
      ['가정','표준 목공 대체안 · 판재 절단 여유 3mm · 출력물 한 장당 최소 1㎡'],
      ['노임 적용',q.work?q.basis+' 가정. 현장 노임을 제작에 준용. 실제 공수와 관련 세금·부담금 별도 확인':'투입 기준 미확인 금액은 합계에서 제외'],
      [],['도면 번호','사례 번호','너비 mm','깊이 mm','높이 mm'],
      ...q.items.map(i=>[i.n,i.postId,i.w,i.d,i.h]),
      [],['도면 번호','판재','장 번호','부품','가로 mm','세로 mm','재단 X','재단 Y'],
      ...Object.entries(q.sheets).flatMap(([sku,sheets])=>sheets.flatMap((parts,index)=>parts.map(p=>[p.n,rates[sku].name,index+1,p.label,p.w,p.h,p.x,p.y]))),
      [],['도면 번호','출력 가로 mm','출력 세로 mm','청구 면적 가정 ㎡'],...q.prints.map(p=>[p.n,p.w,p.h,p.area])
    ]
    return '\ufeff'+table.map(row=>row.map(v=>'"'+String(v??'').replace(/^[=+@-]/,"'$&").replaceAll('"','""')+'"').join(',')).join('\r\n')
  }
  return {calculate,pack,recipe,rates,csv}
})()
