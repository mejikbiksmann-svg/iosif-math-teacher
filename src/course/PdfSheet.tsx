import {useEffect,useRef,useState,type PointerEvent} from 'react'
import worker from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import {Whiteboard} from '../components/Whiteboard'

type Rect={x:number;y:number;w:number;h:number}
type Run=Rect&{text:string}
type Input={file:File;page:number;scope:string;onSheet:()=>void;onClose:()=>void}
const full={x:0,y:0,w:1,h:1}
function valid(r:Rect){
  return r&&[r.x,r.y,r.w,r.h].every(Number.isFinite)&&r.x>=0&&r.y>=0&&r.w>=.015&&r.h>=.015&&r.x+r.w<=1.001&&r.y+r.h<=1.001
}
function rectKey(r:Rect){return [r.x,r.y,r.w,r.h].map(x=>Math.round(x*10000)).join('-')}

// Only a local raster is mounted. No HTML, annotations or PDF actions.
export function PdfSheet({file,page,scope,onSheet,onClose}:Input){
  const runs=useRef<Run[]>([])
  const canvas=useRef<HTMLCanvasElement>(null)
  const start=useRef<{x:number;y:number;id:number}|null>(null)
  const [ready,done]=useState(false)
  const [error,fail]=useState('')
  const [notice,warn]=useState('')
  const [crop,mark]=useState(full)
  const [history,remember]=useState<Rect[]>(()=>{
    try{
      const items=JSON.parse(localStorage.getItem(scope)??'[]')
      if(Array.isArray(items))return items.filter(valid).slice(0,16)
    }catch{ /* no saved selections */ }
    return []
  })
  const [paper,place]=useState<{url:string;ratio:number;id:string;text:string}>()
  useEffect(()=>{
    const target=canvas.current!
    let active=true
    let task:import('pdfjs-dist').PDFDocumentLoadingTask|undefined
    async function render(){
      if(file.size>160*1024*1024)throw Error('PDF больше 160 МБ. Выбери файл поменьше.')
      const pdf=await import('pdfjs-dist')
      pdf.GlobalWorkerOptions.workerSrc=worker
      const data=await file.arrayBuffer()
      if(!active)return
      task=pdf.getDocument({data,isEvalSupported:false,useWasm:false,useWorkerFetch:false,enableXfa:false,
        maxImageSize:24000000,canvasMaxAreaInBytes:24000000,stopAtErrors:true})
      const doc=await task.promise
      if(!active)return
      if(!Number.isInteger(page)||page<1||page>doc.numPages){
        fail('В PDF нет такого листа. Проверь номер в библиотеке.');return
      }
      const sheet=await doc.getPage(page)
      if(!active)return
      const size=sheet.getViewport({scale:1})
      const viewport=sheet.getViewport({scale:2048/Math.max(size.width,size.height)})
      if(![viewport.width,viewport.height].every(v=>Number.isFinite(v)&&v>=1&&v<2050))throw Error()
      target.width=Math.round(viewport.width);target.height=Math.round(viewport.height)
      await sheet.render({canvas:target,viewport,annotationMode:pdf.AnnotationMode.DISABLE}).promise
      // Read only existing text runs. No OCR, copy to history or voice context.
      try{
        const content=await sheet.getTextContent()
        const boxes:Run[]=[]
        for(const run of content.items){
          if(!('str' in run)||!run.str.trim()||run.dir==='ttb')continue
          const [a,b,c,d,x,y]=pdf.Util.transform(viewport.transform,run.transform)
          const width=run.width*viewport.scale,height=run.height*viewport.scale
          if(a<=0||d>=0||Math.abs(b)+Math.abs(c)>0.01||width<=0||height<=0)continue
          boxes.push({x:x/viewport.width,y:(y-height*.8)/viewport.height,
            w:width/viewport.width,h:height/viewport.height,text:run.str.slice(0,1000)})
          if(boxes.length>=4000)break
        }
        if(active)runs.current=boxes
      }catch{ /* a scanned or protected file can still be drawn on */ }
      if(active)done(true)
    }
    render().catch(()=>{if(active)fail(file.size>160*1024*1024?'PDF больше 160 МБ. Выбери файл поменьше.':'Не удалось показать лист. Проверь файл и поддержку PDF в браузере.')})
      .finally(()=>{if(active&&task){void task.destroy().catch(()=>{});task=undefined}})
    return ()=>{active=false;void task?.destroy().catch(()=>{})}
  },[file,page])
  useEffect(()=>()=>{if(paper)URL.revokeObjectURL(paper.url)},[paper])
  const serial=useRef(0)
  useEffect(()=>()=>{serial.current++},[])
  function show(r:Rect){
    if(!ready||!valid(r))return
    const ticket=++serial.current
    const c=canvas.current!
    const tile=document.createElement('canvas')
    tile.width=Math.round(c.width*r.w);tile.height=Math.round(c.height*r.h)
    const ctx=tile.getContext('2d')
    if(!ctx){fail('Не хватило памяти для фрагмента.');return}
    ctx.drawImage(c,c.width*r.x,c.height*r.y,c.width*r.w,c.height*r.h,0,0,tile.width,tile.height)
    tile.toBlob(blob=>{
      if(ticket!==serial.current)return
      if(!blob){fail('Не удалось перенести фрагмент.');return}
      const id=rectKey(r)
      const list=[r,...history.filter(x=>rectKey(x)!==id)].slice(0,16)
      remember(list)
      try{localStorage.setItem(scope,JSON.stringify(list))}catch{warn('Не удалось запомнить границы фрагмента.')}
      const text=runs.current.filter(b=>b.x>=r.x&&b.y>=r.y&&b.x+b.w<=r.x+r.w&&b.y+b.h<=r.y+r.h)
        .map(b=>b.text).join(' ').slice(0,2000)
      place({id,text,url:URL.createObjectURL(blob),ratio:tile.width/tile.height})
      onSheet()
    })
  }
  function point(e:PointerEvent){
    const b=canvas.current!.getBoundingClientRect()
    const clamp=(x:number)=>Math.min(1,Math.max(0,x))
    return {x:clamp((e.clientX-b.left)/b.width),y:clamp((e.clientY-b.top)/b.height)}
  }
  function drag(e:PointerEvent){
    const a=start.current
    if(!a||a.id!==e.pointerId)return
    const b=point(e)
    mark({x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),w:Math.abs(a.x-b.x),h:Math.abs(a.y-b.y)})
  }
  return <div className="pdf-sheet">
    <button onClick={onClose}>Вернуться к заданию урока</button>
    {error?<p role="alert">{error}</p>:!ready&&<p role="status">Открываю лист на устройстве…</p>}
    <div hidden={!ready||!!paper}>
      <p>Выдели задание стилусом или пальцем. Можно перенести весь лист. Для каждого фрагмента сохраняются свои записи.</p>
      {history.map((r,i)=><button key={rectKey(r)} onClick={()=>show(r)}>{i===0?'Вернуть последний лист':'Ранее выбранный лист '+(i+1)}</button>)}
      <div className="pdf-preview">
        <canvas ref={canvas} aria-label="Выделить участок PDF"
          onPointerDown={e=>{
            if(!start.current&&e.button===0){
              try{e.currentTarget.setPointerCapture(e.pointerId)}catch{return}
              start.current={...point(e),id:e.pointerId}
              drag(e)
            }
          }} onPointerMove={drag} onPointerUp={e=>{if(start.current?.id===e.pointerId){drag(e);start.current=null}}}
          onLostPointerCapture={e=>{if(start.current?.id===e.pointerId)start.current=null}}/>
        <div style={{left:crop.x*100+'%',top:crop.y*100+'%',width:crop.w*100+'%',height:crop.h*100+'%'}}/>
      </div>
      <button disabled={!valid(crop)||crop===full} onClick={()=>show(crop)}>Перенести фрагмент</button>
      <button onClick={()=>show(full)}>Весь лист на доску</button>
    </div>
    {paper&&<>
      <button onClick={()=>place(undefined)}>Другой фрагмент</button>
      <p>Пиши поверх листа. Проверяет взрослый. Этот лист не меняет результат урока.</p>
      {notice&&<p role="alert">{notice}</p>}
      <details key={paper.id}>
        <summary>Текст выделения · только на устройстве</summary>
        <p>{paper.text||'Подходящего текстового слоя нет. Можно решать прямо на изображении.'}</p>
        <small>Сверь с листом. Формулы и порядок слов могут отличаться. Скан не распознаётся.</small>
      </details>
      <Whiteboard scope={scope+'-'+paper.id} underlay={paper}/>
    </>}
  </div>
}
