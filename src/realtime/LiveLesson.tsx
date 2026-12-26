import {useEffect,useRef,useState} from 'react'
import {connect} from './stream'
import type {Mark} from './marks'

type Props={lesson:number;index:number;question:string;add:(mark:Mark)=>void;back:()=>void;assisted:()=>void}

export default function LiveLesson({lesson,index,question,add,back,assisted}:Props){
  const [running,set]=useState(false)
  const [status,message]=useState('Микрофон выключен.')
  const stop=useRef<(()=>void)|null>(null)
  const helped=useRef(false)
  useEffect(()=>()=>{stop.current?.()},[])
  function pause(){
    stop.current?.();stop.current=null
    set(false);message('Микрофон выключен. Когда захочешь, продолжим это задание в новом разговоре.')
  }
  function start(){
    if(stop.current)return
    message('Проверяю разрешение родителя…')
    set(true)
    function ended(){
      stop.current=null
      set(false)
      message('Связь завершена или недоступна. Микрофон выключен. Можно продолжить в уроке.')
    }
    try{
      stop.current=connect({lesson,index,question,message,mark:add,ended,
        assisted:()=>{if(!helped.current){helped.current=true;assisted()}}})
    }catch{ended()}
  }
  return <>
    <h2>{question}</h2>
    <p>Соломон Борисович — голосовой ИИ. Он может ошибаться. Не называй личных данных.</p>
    <p>Только с разрешения родителя. Звук микрофона и это задание будут переданы через закрытый сервер в OpenAI. До двух минут. Проверяй ответ в уроке.</p>
    <p role="status">{status}</p>
    {running?<button onClick={pause}>Пауза · закрыть микрофон</button>:
      <button className="primary" onClick={start}>Включить разговор с OpenAI</button>}
    <button onClick={()=>{pause();back()}}>Завершить и вернуться к заданию</button>
  </>
}
