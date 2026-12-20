// Visitor planning logic. No DOM, network, or storage dependency.
// Only archive IDs and coordinates survive a round-trip. Catalog dimensions are authoritative.
function createVisitorPlanner({engine:E, catalog, topics, price, limit=36}) {
  const floors = E.floors
  const floor = id => floors.find(f => f.id === id)
  const topic = key => topics.find(t => t.key === key)
  const source = post => catalog.byPost.get(post)
  const model = k => E.models.find(m => m.k === k)
  const clone = value => structuredClone(value)
  const history = []
  let state, sequence = 0
  const read = () => clone(state)
  const error = message => { throw new Error(message) }
  const options = () => topics.map(({key,name,floor}) => ({key,name,floor}))
  function item(post, id = 'v-' + (++sequence)) {
    const ref = source(post)
    if (!ref) error('이 아이템을 찾지 못했어요.')
    return {...E.item(ref.m,id,0,0),postId:post}
  }
  function sizeFor(f,i){
    const {w,d,h}=source(i.postId).m
    const resized=h>f.maxH
    const fit=n=>resized?Math.max(100,Math.round(n*(f.maxH-80)/h/10)*10):n
    return {...i,w:fit(w),d:fit(d),h:fit(h),resized}
  }
  function valid(f, i, others) {
    return E.permittedItem(i,E.models) && !E.check(f,i,others)
  }
  // Try the matching editorial position, then other clear positions before using a tight gap.
  function locate(f,i,others) {
    i=sizeFor(f,i)
    if (i.h > f.maxH) return null
    const seeds = E.sample(f)
    const candidates = [...seeds.filter(s=>s.k===i.k), ...seeds.filter(s=>s.k!==i.k)]
    const at = (s, angle=s.angle) => ({...i,x:s.x,y:s.y,angle})
    const preferred=seeds.find(s=>s.k===i.k)
    if(preferred){
      const target=at(preferred)
      if(valid(f,target,others))return target
      const near=E.findSpot(f,target,others)
      if(near&&Math.hypot(near.x-target.x,near.y-target.y)<900&&valid(f,near,others))return near
    }
    for (const margin of [300,0]) {
      for (const s of candidates) {
        const next = at(s)
        if (valid(f,next,others) && (!margin || valid(f,{...next,w:i.w+margin,d:i.d+margin},others))) return next
      }
      for (const angle of [0,90]) {
        const target = at(candidates[0],angle)
        const spot = E.findSpot(f,{...target,w:i.w+margin,d:i.d+margin},others)
        if (spot && valid(f,at(spot),others)) return at(spot)
      }
    }
    return null
  }
  function arrange(f, rows) {
    if (!f) error('공간을 다시 골라 주세요.')
    const placed = []
    for (const i of rows) {
      const next = locate(f,i,placed)
      if (!next) error('모두 놓을 자리가 부족해요. 이전 배치를 유지했어요.')
      placed.push(next)
    }
    return placed
  }
  function start(key, floorId=topic(key)?.floor) {
    const t=topic(key)
    if(!t) error('팝업 목적을 선택해 주세요.')
    const rows=arrange(floor(floorId),t.steps.map(([k])=>item(model(k).post)))
    state={key,floor:floorId,rows}
    history.length=0
    return read()
  }
  function commit(rows, floorId=state.floor) {
    history.push(state)
    if (history.length>40) history.shift()
    state={...state, floor:floorId,rows}
    return read()
  }
  function changeFloor(id) {
    if (id===state.floor) return read()
    return commit(arrange(floor(id),state.rows),id)
  }
  function add(post) {
    if (state.rows.length>=limit) error('더 놓으려면 먼저 아이템 하나를 빼 주세요.')
    const next=locate(floor(state.floor),item(post),state.rows)
    if (!next) error('놓을 곳이 없어요. 아이템을 하나 빼거나 다른 공간을 골라 주세요.')
    return commit([...state.rows,next])
  }
  function remove(id) {
    const rows=state.rows.filter(i=>i.id!==id)
    if (rows.length===state.rows.length) error('아이템을 다시 선택해 주세요.')
    return commit(rows)
  }
  function move(id,x,y) {
    const f=floor(state.floor), old=state.rows.find(i=>i.id===id)
    if (!old || !Number.isFinite(x) || !Number.isFinite(y)) error('도면 안의 빈 곳을 눌러 주세요.')
    const next={...old,x:Math.round(x),y:Math.round(y)}
    if (old.x===next.x && old.y===next.y) return read()
    if (!valid(f,next,state.rows)) error('그곳에는 놓을 수 없어요. 도면 안의 다른 빈 곳을 눌러 주세요.')
    return commit(state.rows.map(i=>i===old?next:i))
  }
  function undo() {
    if (history.length) state=history.pop()
    return read()
  }
  function serialize() {
    return JSON.stringify({v:1,key:state.key,floor:state.floor,rows:state.rows.map(({postId,x,y,angle})=>[postId,x,y,angle])})
  }
  function restore(raw,key) {
    try {
      if(typeof raw!=='string'||raw.length>6400) return false
      const d=JSON.parse(raw), f=floor(d.floor)
      if (!f || !topic(key) || d.key!==key || d.v!==1 || !Array.isArray(d.rows) || d.rows.length>limit) return false
      const rows=[]
      for (const row of d.rows) {
        if (!Array.isArray(row)||row.length!==4||!row.every(Number.isSafeInteger)) return false
        const [post,x,y,angle]=row, i=sizeFor(f,{...item(post),x,y,angle})
        if(!valid(f,i,rows)) return false
        rows.push(i)
      }
      state={key,floor:d.floor,rows}
      history.length=0
      return true
    } catch {return false}
  }
  function summary() {
    const {key,floor:floorId,rows}=state, t=topic(key), lines=new Map()
    for (const i of rows) {
      const ref=source(i.postId)
      if (!lines.has(ref.post)) lines.set(ref.post,{post:ref.post,name:ref.m.name,qty:0,unit:price?.(i.k)})
      lines.get(ref.post).qty++
    }
    const items=[...lines.values()]
    const flow=t.steps.filter(([k])=>rows.some(i=>i.postId===model(k).post)).map(([,name])=>name)
    return {key,floor:floorId,goal:t.goal,flow,items,count:rows.length,
      exampleTotal:price&&items.reduce((sum,line)=>sum+line.unit*line.qty,0)}
  }
  function search(text='',offset=0,size=8) {
    const result=catalog.find('',text.trim().slice(0,80))
    return {count:result.length,rows:result.slice(offset,offset+size).map(({post,brand,src,m})=>({post,brand,src,name:m.name}))}
  }
  return {options,start,read,changeFloor,add,remove,move,undo,canUndo:()=>history.length>0,summary,search,serialize,restore}
}
