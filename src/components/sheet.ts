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

export async function loadSheet(key:string):Promise<Sheet>{
  const db=await database()
  const saved=await new Promise<Draft|undefined>((resolve,reject)=>{
    const req=db.transaction('sheets').objectStore('sheets').get(key)
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
  const recovered=!!saved&&!valid(saved.current)
  if(recovered&&!valid(saved?.previous))throw Error('Damage to both copies')
  const initial:Draft=saved?{
    current:recovered?saved.previous!:saved.current,
    previous:!recovered&&valid(saved.previous)?saved.previous:undefined
  }:blank()
  return {initial,recovered,write:({current,previous})=> new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('sheets','readwrite')
    tx.oncomplete=()=>resolve()
    tx.onabort=()=>reject(tx.error)
    tx.objectStore('sheets').put({
      current:portable(current),previous:previous&&portable(previous)
    },key)
  })}
}
