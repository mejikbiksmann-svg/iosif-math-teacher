import type { BoardState } from './WhiteboardLegacy'

export type Draft = { current:BoardState; previous?:BoardState }
export const blank = ():Draft=>({current:{strokes:[],shapes:[]}})
export type Sheet = {initial:Draft; write?:(draft:Draft)=>Promise<void>; recovered?:boolean}

function valid(board:BoardState|undefined):board is BoardState {
  return !!board && Array.isArray(board.strokes) && Array.isArray(board.shapes)
    && board.strokes.every(s=>s && Number.isFinite(s.id) && Number.isFinite(s.width)
      && typeof s.color==='string' && Array.isArray(s.points)
      && s.points.every(p=>p && Number.isFinite(p.x) && Number.isFinite(p.y)))
    && board.shapes.every(s=>s && ['line','arrow','rect','ellipse','text','sticky'].includes(s.kind)
      && [s.id,s.x,s.y,s.w,s.h,s.rotation,s.width].every(Number.isFinite)
      && (s.text===undefined||typeof s.text==='string') && typeof s.color==='string')
}

// The worksheet, teacher's annotations and imported files never enter the drawing store.
function portable(board:BoardState){
  return {strokes:board.strokes, shapes:board.shapes.filter(s=>s.kind!=='image')}
}

let connection:Promise<IDBDatabase>|undefined
function database(){
  if(!connection)connection=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('grade3-drawing-v1',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('sheets')
    req.onerror=()=>reject(req.error)
    req.onblocked=()=>reject(Error('blocked'))
    req.onsuccess=()=>resolve(req.result)
  })
  return connection
}

// A reload can terminate a readwrite transaction after the pen lifts but
// before the browser commits it. Mirror only outstanding writes on exit.
// Never serialize imported images. Keep normal pen moves off Web Storage.
const pending=new Map<string,Draft>()
const recoveryKey=(key:string)=>'grade3.unfinished.'+key
function rescue(key:string,draft:Draft){
  try{sessionStorage.setItem(recoveryKey(key),JSON.stringify(draft))}catch{ /* quota or private mode */ }
}
window.addEventListener('pagehide',()=>{
  for(const [key,draft] of pending)rescue(key,draft)
})
function write(db:IDBDatabase,key:string,draft:Draft){
  pending.set(key,draft)
  if(document.hidden)rescue(key,draft)
  return new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('sheets','readwrite')
    tx.oncomplete=()=>{
      if(pending.get(key)===draft){
        pending.delete(key)
        try{sessionStorage.removeItem(recoveryKey(key))}catch{ /* no tab storage */ }
      }
      resolve()
    }
    tx.onabort=()=>reject(tx.error)
    tx.objectStore('sheets').put(draft,key)
    tx.commit?.()
  })
}

export async function loadSheet(key:string):Promise<Sheet>{
  const db=await database()
  const stored=await new Promise<Draft|undefined>((resolve,reject)=>{
    const req=db.transaction('sheets').objectStore('sheets').get(key)
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
  let interrupted=pending.get(key)
  if(!interrupted)try{
    const saved=JSON.parse(sessionStorage.getItem(recoveryKey(key))??'null')
    if(valid(saved?.current))interrupted=saved
  }catch{ /* keep the original copy */ }
  const saved=interrupted??stored
  const recovered=!!saved&&!valid(saved.current)
  if(recovered&&!valid(saved?.previous))throw Error('Damage to both copies')
  const initial:Draft=saved?{
    current:recovered?saved.previous!:saved.current,
    previous:!recovered&&valid(saved.previous)?saved.previous:undefined
  }:blank()
  const persist=({current,previous}:Draft)=>write(db,key,{
    current:portable(current),previous:previous&&portable(previous)
  })
  if(interrupted)await persist(initial).catch(()=>{/* keep the tab copy */})
  return {initial,recovered,write:persist}
}
