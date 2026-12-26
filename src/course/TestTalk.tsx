import {useEffect,useRef,useState} from 'react'
import {checkedReply,privateCoach,testCoach} from './coaching'
import {classify,speech} from './talk'
import type {useVoice} from './useVoice'

export function TestTalk({voice,n,external,onHint,onBack}:{voice:ReturnType<typeof useVoice>;n:number;external:boolean;onHint:()=>void;onBack:()=>void}){
  const [reply,set]=useState(()=>speech('choose','choose',n,external))
  const [remote,connect]=useState(false)
  const [error,fail]=useState(false)
  const [paused,pause]=useState(false)
  const [busy,wait]=useState(false)
  const [draft,edit]=useState('')
  const pending=useRef<AbortController|null>(null)
  function stop(){
    pending.current?.abort()
    pending.current=null
    wait(false);voice.stop()
  }
  useEffect(()=>{
    function hide(){if(document.hidden){pending.current?.abort();wait(false)}}
    document.addEventListener('visibilitychange',hide)
    return ()=>{pending.current?.abort();document.removeEventListener('visibilitychange',hide)}
  },[])
  async function ask(text:string){
    stop()
    const move=classify(text)
    if(move==='back')return onBack()
    if(move==='stop')return
    if(move==='pause')return pause(true)
    if(move==='resume'){pause(false);return voice.say(reply.line)}
    if(paused)return
    if(move==='repeat')return voice.say(reply.line,true)
    const ctrl=new AbortController()
    pending.current=ctrl
    const turn=Object.freeze({phase:reply.phase,move})
    const timer=setTimeout(()=>{if(pending.current===ctrl){stop();connect(false);fail(true)}},6000)
    wait(true);fail(false)
    try{
      const adapter=remote?privateCoach:testCoach
      const response=await adapter.respond(turn,ctrl.signal)
      if(ctrl.signal.aborted)return
      const {cue}=checkedReply(turn,response)
      const next=speech(cue,turn.phase,n,external)
      set(next)
      if(!external&&['method','meaning','verify','drawing','reason'].includes(cue))onHint()
      voice.say(next.line)
    }catch{
      if(!ctrl.signal.aborted){connect(false);fail(true)}
    }finally{
      clearTimeout(timer)
      if(pending.current===ctrl){pending.current=null;wait(false)}
    }
  }
  return <div className="test-talk">
    <strong>Разговор · тест · {remote?'закрытый сервер':'на устройстве'}</strong>
    <p>Короткие вопросы по сценарию, без свободного диалога с ИИ. {external&&'Содержимое PDF я не читаю.'}</p>
    {import.meta.env.VITE_PRIVATE_TUTOR==='true'&&<button onClick={()=>{stop();connect(!remote)}}>{remote?'Вернуться в местный режим':'Передавать коды вопросов и этапов на закрытый сервер до выхода из разговора'}</button>}
    {error&&<p role="alert">Связь прервалась. Продолжим на устройстве. Урок на месте.</p>}
    <p aria-live="polite">{paused?'Отдохни. Когда захочешь, скажи «продолжим».':busy?'Подожди немного…':reply.line}</p>
    {!paused&&<>
      <button onClick={()=>ask('первое')}>{reply.a}</button>
      <button onClick={()=>ask('второе')}>{reply.b}</button>
      <form onSubmit={e=>{e.preventDefault();if(draft.trim()){void ask(draft);edit('')}}}>
        <input aria-label="Вопрос учителю" maxLength={120} autoComplete="off" value={draft} onChange={e=>edit(e.target.value)}/>
        <button>Спросить</button>
      </form>
      <button onClick={()=>ask('повтори')}>Повторить</button>
    </>}
    <button className="primary" onClick={()=>{const active=voice.listening;stop();if(!active)voice.listenPhrase(ask)}}>{voice.listening?'Остановить микрофон':'Спросить голосом'}</button>
    <button onClick={stop}>Стоп</button>
    <button onClick={()=>ask(paused?'продолжим':'пауза')}>{paused?'Продолжить':'Пауза'}</button>
    <button onClick={()=>ask('назад')}>{external?'К листу':'К заданию'}</button>
  </div>
}
