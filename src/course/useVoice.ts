import { useEffect, useRef, useState } from 'react'

import { localDialogue, type Intent, type LessonDialogue, type Turn } from './dialogue'

type Recognition = {
  processLocally?:boolean; lang:string; start():void; abort():void
  onresult:(event:{results:{transcript:string}[][]})=>void
  onerror:(event:{error:string})=>void
  onend:()=>void
}
type Constructor = {
  new():Recognition
  available?:(options:{langs:string[];processLocally:true})=>Promise<string>
}
type WebSpeech = Window & {SpeechRecognition?:Constructor; webkitSpeechRecognition?:Constructor}

function spoken(value:string){
  const words:Record<string,string>={'+':'плюс','−':'минус','×':'умножить на',':':'разделить на','=':'равно','>':'больше','<':'меньше','∈':'принадлежит','→':'получаем','≤':'меньше или равно','∩':'пересечение','∪':'объединение','□':'окошко'}
  return value.replace(/[+−×:=>∙<∈→≤∩∪□]/g,x=>' '+(words[x]??'умножить на')+' ').replace(/[{}]/g,' ').replace(/км(?=\s|$|[.,?])/g,'километров').replace(/(\d)\s*см(?=\s|[.,?]|$)/g,'$1 сантиметров').replace(/(\d)\s*м(?=\s|[.,?]|$)/g,'$1 метров').replace(/(\d)\s*ч(?=\s|[.,?]|$)/g,'$1 часов').replace(/(\d)\s*мин(?=\s|[.,?]|$)/g,'$1 минут').replace(/(\d)\s*кг(?=\s|[.,?]|$)/g,'$1 килограммов')
}

export function useVoice(step:Turn['step'],onIntent:(intent:Intent)=>string|void,
  dialogue:LessonDialogue=localDialogue){
  const [enabled,setEnabled]=useState(false)
  const [status,setStatus]=useState('')
  const [listening,setListening]=useState(false)
  const mic=useRef<Recognition|null>(null)
  const serial=useRef(0)
  const turn=useRef<AbortController|null>(null)
  function stop(){
    ++serial.current
    turn.current?.abort();turn.current=null
    const active=mic.current; mic.current=null
    try{active?.abort()}catch{ /* engine already stopped */ }
    window.speechSynthesis?.cancel()
    setListening(false);setStatus('')
  }
  useEffect(()=>{
    function hide(){if(document.hidden)stop()}
    document.addEventListener('visibilitychange',hide)
    window.speechSynthesis?.getVoices()
    return ()=>{document.removeEventListener('visibilitychange',hide);stop()}
  },[])
  function say(line:string,force=enabled){
    stop()
    if(!force)return
    const synth=window.speechSynthesis
    const voice=synth?.getVoices().find(v=>v.localService&&/^ru([-_]|$)/i.test(v.lang))
    if(!voice){setStatus('Нет местного русского голоса. Читай текст или установи голос на устройстве и нажми «Повторить».');return}
    const token=serial.current
    const utterance=new SpeechSynthesisUtterance(spoken(line))
    utterance.lang='ru-RU';utterance.voice=voice;utterance.rate=.92
    utterance.onerror=()=>{if(token===serial.current)setStatus('Озвучить не вышло. Текст остаётся на экране.')}
    synth.speak(utterance)
  }
  async function capture(onPhrase?:(phrase:string)=>void){
    stop()
    const token=serial.current
    const platform=window as WebSpeech
    const Engine=platform.SpeechRecognition??platform.webkitSpeechRecognition
    const fallback='Местное распознавание недоступно. Введи ответ или выбери цифры стилусом.'
    try {
      if(!Engine){setStatus(fallback);return}
      // Some browsers expose speech recognition even with no input device.
      // Never request media tracks or download language packs automatically.
      setListening(true);setStatus('Проверяю местный микрофон…')
      const devices=await navigator.mediaDevices?.enumerateDevices?.()
      if(token!==serial.current)return
      if(!devices?.some(device=>device.kind==='audioinput')){
        stop();setStatus('Микрофон не найден или закрыт. Можно продолжить без него.');return
      }
      const r=new Engine()
      if(!('processLocally' in r)){stop();setStatus(fallback);return}
      r.processLocally=true
      if(!r.processLocally){stop();setStatus(fallback);return}
      if(Engine.available){
        const state=await Engine.available({langs:['ru-RU'],processLocally:true})
        if(token!==serial.current)return
        if(state!=='available'){stop();setStatus(fallback);return}
      }
      r.lang='ru-RU'
      mic.current=r
      r.onresult=async e=>{
        if(mic.current!==r)return
        const text=e.results[0]?.[0]?.transcript??''
        stop()
        if(onPhrase){onPhrase(text);return}
        const request=new AbortController()
        turn.current=request
        try{
          const intent=await dialogue.interpret({text,step},request.signal)
          if(request.signal.aborted)return
          turn.current=null
          const notice=onIntent(intent)
          if(notice)setStatus(notice)
        }catch{
          if(!request.signal.aborted)setStatus('Не удалось разобрать фразу. Можно воспользоваться кнопками.')
        }
      }
      r.onerror=e=>{
        if(mic.current!==r)return
        mic.current=null;setListening(false)
        setStatus(e.error==='not-allowed'?'Микрофон закрыт. Можно продолжить без него.':fallback)
      }
      r.onend=()=>{if(mic.current===r){mic.current=null;setListening(false);setStatus('Можно повторить или написать ответ.')}}
      setListening(true);setStatus('Слушаю одну фразу…');r.start()
    } catch {if(token===serial.current){stop();setStatus(fallback)}}
  }
  return {say,stop,listen:()=>capture(),listenPhrase:capture,listening,status,enabled,
    enable:(line:string)=>{setEnabled(true);say(line,true)},
    mute:()=>{setEnabled(false);stop()}}
}
