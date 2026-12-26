import type {Mark} from '../realtime/marks'
import { useEffect, useRef, useState } from 'react'
import { Whiteboard as Canvas } from './WhiteboardLegacy'

import { blank, loadSheet, type Sheet } from './sheet'

type Point = { x: number; y: number }
const midpoint = (a:Point,b:Point) => ({x:(a.x+b.x)/2, y:(a.y+b.y)/2})
const distance = (a:Point,b:Point) => Math.max(1,Math.hypot(a.x-b.x,a.y-b.y))
const clamp = (z:number) => Math.min(5,Math.max(.18,z))

// One camera in CSS pixels. A pen owns the stroke until release, even if a palm lands.
export function Whiteboard({marks,underlay,paper,scope}:{marks?:Mark[];underlay?:{url:string;ratio:number};paper?:string[];scope:string}){
  return <LoadBoard key={scope} scope={scope} marks={marks} underlay={underlay} paper={paper}/>
}

function LoadBoard({marks,underlay,paper,scope}:{marks?:Mark[];underlay?:{url:string;ratio:number};paper?:string[];scope:string}){
  const [sheet,setSheet]=useState<Sheet>()
  useEffect(()=>{
    let active=true
    loadSheet(scope).then(value=>{if(active)setSheet(value)})
      .catch(()=>{if(active)setSheet({initial:blank()})})
    return ()=>{active=false}
  },[scope])
  return sheet?<Surface sheet={sheet} marks={marks} underlay={underlay} paper={paper} scope={scope}/>:<p>Открываю доску…</p>
}

function Surface({marks,underlay,paper,scope,sheet}: {marks?:Mark[];underlay?:{url:string;ratio:number};paper?:string[];scope:string;sheet:Sheet}) {
  const host = useRef<HTMLDivElement>(null)
  const [reset, setReset] = useState(0)
  useEffect(()=>{
    const svg = host.current!.querySelector<SVGSVGElement>('svg[data-paper]')!
    const touches = new Map<number,Point>()
    let owner:number|null=null
    let x=0,y=0,z=1,ready=false
    const viewKey='grade3.camera.'+scope
    if(!reset)try{
      const v=JSON.parse(localStorage.getItem(viewKey)??'null')
      if(v&&[v.x,v.y,v.z].every(Number.isFinite)&&v.z===clamp(v.z)){
        x=v.x;y=v.y;z=v.z;ready=true
      }
    }catch{ /* defaults */ }
    function saveView(){
      if(ready)try{localStorage.setItem(viewKey,JSON.stringify({x,y,z}))}catch{ /* drawing storage is independent */ }
    }
    const render=()=>{
      const w=svg.clientWidth,h=svg.clientHeight
      if(!w||!h) return
      if(!ready){ z=Math.min(1,w/800); x=600-w/(2*z); y=325-h/(2*z); ready=true }
      svg.setAttribute('viewBox',[x,y,w/z,h/z].join(' '))
      svg.style.backgroundSize=24*z+'px '+24*z+'px'
      svg.style.backgroundPosition=(-x*z-12*z)+'px '+(-y*z-12*z)+'px'
      host.current!.querySelector('output')!.textContent=Math.round(100*z)+'%'
    }
    const position=(e:MouseEvent)=>{
      const r=svg.getBoundingClientRect()
      return {x:e.clientX-r.left,y:e.clientY-r.top}
    }
    const transform=(before:Point,after:Point,next:number)=>{
      x+=before.x/z-after.x/next; y+=before.y/z-after.y/next; z=next;render()
    }
    const wheel=(e:WheelEvent)=>{
      e.preventDefault()
      if(owner===null&&!touches.size)transform(position(e),position(e),clamp(z*Math.exp(-e.deltaY*.0015)))
    }
    const route=(e:PointerEvent)=>{
      const id=e.pointerId
      const end=['pointerup','pointercancel','lostpointercapture'].includes(e.type)
      if(e.type==='pointerdown'){
        if(e.target instanceof HTMLTextAreaElement) return
        if(owner===null && !touches.size && e.pointerType!=='touch' && svg.dataset.tool!=='hand' && e.button===0){
          owner=id
          if(svg.hasPointerCapture?.(id)===false)try{svg.setPointerCapture(id)}catch{ /* virtual input */ }
        }else if(owner===null && (e.pointerType==='touch'||svg.dataset.tool==='hand'||e.button===1) && touches.size<2){
          touches.set(id,position(e))
          try{svg.setPointerCapture(id)}catch{ /* virtual input */ }
        }
      }
      if(owner===id){if(end) owner=null; return}
      if(e.target instanceof HTMLTextAreaElement && !touches.has(id))return
      e.stopPropagation()
      if(e.cancelable)e.preventDefault()
      const a=touches.get(id)
      if(!a)return
      if(end){touches.delete(id);saveView();return}
      const b=position(e)
      const other=[...touches.entries()].find(([key])=>key!==id)?.[1]
      if(other)transform(midpoint(a,other),midpoint(b,other),clamp(z*distance(b,other)/distance(a,other)))
      else transform(a,b,z)
      touches.set(id,b)
    }
    const events=['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'] as const
    events.forEach(name=>svg.addEventListener(name,route,true))
    svg.addEventListener('wheel',wheel,{passive:false})
    const observer=new ResizeObserver(render)
    observer.observe(svg);render()
    if(reset)saveView()
    window.addEventListener('pagehide',saveView)
    return ()=>{
      saveView()
      window.removeEventListener('pagehide',saveView)
      events.forEach(name=>svg.removeEventListener(name,route,true))
      svg.removeEventListener('wheel',wheel);observer.disconnect()
    }
  },[reset,scope])
  return <div ref={host} className="math-board">
    <Canvas marks={marks} underlay={underlay} paper={paper} sheet={sheet}/>
    <button className="home-view" onClick={()=>setReset(r=>r+1)}><output/> · В центр</button>
  </div>
}
