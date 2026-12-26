import { useState } from 'react'
import { Whiteboard } from '../components/Whiteboard'
import { navigate } from '../navigation/router'
import { correct, fresh, lessons, read, required, save, stages, summarize, url, type Lesson, type Session } from './model'
import { Sketch } from './Sketch'
import { SourceLink } from './Library'
import { useVoice } from './useVoice'

export function Tutor({lesson:l}:{lesson:Lesson}){
  const [session,setSession]=useState<Session>(()=>read().sessions[l.n]??fresh())
  const [started,start]=useState(false)
  const [value,setValue]=useState('')
  const [rephrase,showParts]=useState(false)
  const [message,setMessage]=useState('')
  const [paused,pause]=useState(false)
  const [warning,warn]=useState(false)
  const [bonus,challenge]=useState(false)
  const voice=useVoice(setValue)
  const total=required(l)
  const exam=l.kind==='test'
  const repair=l.kind==='repair'
  const [priority]=useState(()=>repair?read().reports.filter(r=>r.lesson===l.n-1).at(-1)?.repeat??[]:[])
  const [order]=useState(()=>session.order??Array.from({length:total},(_,i)=>i).sort((a,b)=>
    Number(priority.includes(l.questions[b].skill))-Number(priority.includes(l.questions[a].skill))))
  const index=bonus?total:order[session.step]
  const q=l.questions[index]
  const skill=lessons[q.skill-1]
  const current=session.attempts[session.step]??{step:session.step,skill:q.skill,errors:0,hints:0,solved:false}
  const [challengeTries,setChallengeTries]=useState(0)
  const solved=bonus?session.bonus:current.solved
  const help=bonus?challengeTries>0:!!(current.hints||current.errors)
  const theory=!bonus&&session.step===0
  const worked=!bonus&&(repair||l.kind==='review')
  const intro=theory&&l.kind!=='review'?l.explain:''
  const explanation=worked&&!bonus?skill.explain:workingText()
  function workingText(){
    if(theory)return intro
    if(bonus)return 'Попробуй задачу со звёздочкой. Можно вернуться к итогу в любой момент.'
    if(session.step===1)return 'Откроем рабочую тетрадь. Попробуй сам.'
    if(session.step===total-1)return 'Последняя проверка. Вспомни, как проверить результат.'
    return 'Можешь набросать схему на доске и дать ответ целиком.'
  }
  const lines=worked&&!bonus?skill.board:l.board
  const prompt=[theory&&worked?intro:'',explanation,(theory||worked)&&!exam?lines.join('. '):'',q.text].filter(Boolean).join(' ')
  const greeting='Здравствуй! Я Соломон Борисович. Сегодня у нас такая цель. '+l.title+'. '
  const result=summarize(l,session)
  function persist(s:Session,finish=false){
    const ordered={...s,order}
    setSession(ordered)
    if(!save(l.n,ordered,finish?summarize(l,ordered):undefined))warn(true)
  }
  function update(answer:boolean,hint=false){
    if(bonus){
      if(answer)persist({...session,bonus:true})
      else setChallengeTries(x=>x+1)
      return
    }
    const a={...current,errors:current.errors+Number(!answer&&!hint),hints:current.hints+Number(hint),solved:answer}
    persist({...session,attempts:[...session.attempts.slice(0,session.step),a]})
  }
  function tell(line:string){setMessage(line);voice.say(line)}
  function support(hint=false){
    const count=bonus?challengeTries:current.errors+current.hints
    update(false,hint)
    showParts(true)
    const parts=q.text.split(/(?<=[.?])\s+/)
    const idea=count%2===0?skill.again:
      skill.explain+' '+(parts.length>1?'Сначала нарисуй условие. '+parts[0]+' Теперь посмотри, что нужно узнать.':'Расставь данные на доске. Сверь каждый шаг с образцом.')
    tell((hint?'Зайдём с другой стороны. ':'Пока не сошлось. ')+idea+(count?' Можно взять паузу.':''))
  }
  function check(){
    if(!value.trim()||solved||paused)return
    if(!correct(l.n,index,value)){support();return}
    update(true)
    tell(bonus?'Задача со звёздочкой решена!':session.step===total-1?'Верно! Когда будешь готов, подведём итог.':help?'Теперь получилось!':'Верно! Продолжим, когда захочешь.')
  }
  function advance(){
    if(!solved)return
    showParts(false);setMessage('');setValue('')
    if(bonus){challenge(false);voice.stop();return}
    if(session.step+1===total){
      persist({...session,done:true},true)
      voice.say('Мы закончили. '+l.title+'. '+result.understanding+' Спасибо за работу! Можно отдохнуть.')
      return
    }
    const next=session.step+1
    const question=l.questions[order[next]]
    const topic=lessons[question.skill-1]
    persist({...session,step:next})
    voice.say((next===1?'Теперь практика в рабочей тетради. ':'')+
      (worked?topic.explain+' '+topic.board.join('. ')+'. ':next===total-1?'Проверим понимание. ':'')+question.text)
  }
  const summary=session.done&&!bonus
  const source=theory?'book':'workbook'
  return <div className="tutor">
    <button onClick={()=>navigate('/lessons')}>← Мои уроки</button>
    <h1>{l.n}. {l.title}</h1>
    {warning&&<p role="alert">Хранилище недоступно. После закрытия вкладки этот прогресс может пропасть.</p>}
    {summary?<section className="card">
      <h2>Итог урока</h2><p>{result.understanding}</p>
      {result.repeat.length>0&&<p>Полезно повторить — {result.repeat.map(n=>lessons[n-1].title).join(', ')}</p>}
      <button onClick={()=>voice.say(result.understanding,true)}>Повторить итог</button>
      <button onClick={voice.stop}>Стоп</button>
      {!session.bonus?<button onClick={()=>{start(true);challenge(true);setValue('');setMessage('');voice.say('Отдельная задача со звёздочкой. '+l.questions[total].text)}}>★ Задача для подготовки к 57-й школе</button>:<p>★ Дополнительная задача решена</p>}
      <button onClick={()=>{voice.stop();persist(fresh());start(false);showParts(false);setMessage('');setValue('')}}>Пройти ещё раз</button>
      {result.next&&<button className="primary" onClick={()=>navigate(url(result.next!))}>К следующему уроку</button>}
    </section>:<>
      <section className="card">
        <SourceLink key={source} source={source} lesson={l}/>
        {!started?<><p>Соломон Борисович · {total} {total===4?'шага':'шагов'} · в своём темпе</p>
          <button className="primary" onClick={()=>{start(true);voice.enable(greeting+(solved?'Этот шаг уже решён. Продолжим?':prompt))}}>Начать с голосом</button>
          <button onClick={()=>start(true)}>Читать без звука</button>
          <p>Речь и микрофон работают только при локальной поддержке русского языка. Звук не записывается приложением.</p>
        </>:<>
          <div className="tools">
            <button onClick={()=>{voice.stop();pause(!paused);if(paused)voice.say(solved?'Этот шаг решён.':prompt)}}>{paused?'Продолжить':'Пауза'}</button>
            <button onClick={voice.stop}>Стоп</button>
            {!paused&&<><button onClick={()=>voice.say(message||prompt,true)}>Повторить</button>
              <button onClick={()=>voice.enabled?voice.mute():voice.enable(prompt)}>{voice.enabled?'Без звука':'Включить голос'}</button></>}
            {bonus&&!solved&&<button onClick={()=>{voice.stop();pause(false);challenge(false)}}>К итогу</button>}
          </div>
          {paused?<p>Отдохни. Мы продолжим с этого же места.</p>:<>
            <span className="badge">{bonus?'★ 57 · дополнительно':(session.step+1)+' из '+total+' · '+(exam?'Проверочная':repair?'Разбор':stages[session.step])}</span>
            {theory&&worked&&intro&&<p>{intro}</p>}
            {repair&&priority.includes(q.skill)&&<p>В прошлой работе здесь понадобилась помощь или повторная попытка.</p>}
            <p>{explanation}</p>
            {(theory||worked&&!bonus||help)&&<Sketch lesson={help||worked?skill:l} lines={help?skill.board:lines}/>}
            <h2>{q.text}</h2>
            {rephrase&&!solved&&q.text.split(/(?<=[.?])\s+/).length>1&&<ol>
              {q.text.split(/(?<=[.?])\s+/).map((part,i)=><li key={i}>{part}</li>)}
            </ol>}
            <div className="feedback" aria-live="polite">{message||(solved?'Верно!':help?skill.again:'')}</div>
            {!solved?<form onSubmit={e=>{e.preventDefault();check()}}>
              <input aria-label="Ответ" value={value} onChange={e=>setValue(e.target.value)} placeholder="Число или да / нет" autoComplete="off" maxLength={100}/>
              <button type="submit" className="primary" disabled={!value.trim()||voice.listening}>Проверить</button>
              <button type="button" onClick={voice.listening?voice.stop:voice.listen}>{voice.listening?'Остановить микрофон':'Ответить голосом'}</button>
              <button type="button" onClick={()=>support(true)}>Объясни иначе</button>
              <div className="digits">{['1','2','3','4','5','6','7','8','9','0','Да','Нет','⌫','Стереть'].map(k=><button type="button" key={k} onClick={()=>setValue(v=>k==='Стереть'?'':k==='⌫'?v.slice(0,-1):k.length>1?k:(/^\d*$/.test(v)?v:'')+k)}>{k}</button>)}</div>
            </form>:<button className="primary" onClick={advance}>{bonus?'К итогу':session.step===total-1?'Подвести итог':theory?'К практике':'Дальше'}</button>}
            <small>Решай на доске. Для проверки введи итог без единиц или нажми кнопки стилусом. Рукопись остаётся черновиком.</small>
          </>}
        </>}
      </section>
      {started&&<div hidden={paused}><Whiteboard paper={help?skill.board:theory||worked?lines:[q.text.length<46?q.text:'Нарисуй схему здесь']}/></div>}
    </>}
    {voice.status&&<p role="status" className="voice-status">{voice.status}</p>}
  </div>
}
