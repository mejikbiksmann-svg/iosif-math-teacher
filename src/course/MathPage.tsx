import { useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { navigate, routePath } from '../navigation/router'
import { checks, lessons, nextLesson, read, recoveryNotice, url, type Lesson } from './model'
import { Library } from './Library'
import { Tutor } from './Tutor'
import './course.css'

function Row({l}:{l:Lesson}){
  const session=read().sessions[l.n]
  return <a className="list-row" href={routePath(url(l.n))} onClick={e=>{if(!e.metaKey&&!e.ctrlKey){e.preventDefault();navigate(url(l.n))}}}>
    <div className="date-box"><strong>{l.n}</strong></div>
    <div className="row-main"><strong>{l.title}</strong><span>Часть {l.part} · неделя {Math.ceil(l.n/4)}</span></div>
    <span className={'badge '+(session?.done?'completed':'')}>{session?.done?'Завершён':session?'Продолжить':'Предстоит'}</span><ChevronRight size={18}/>
  </a>
}

function Catalog({list,title}:{list:Lesson[];title:string}){
  const [query,filter]=useState('')
  const [part,select]=useState(0)
  const filtered=list.filter(l=>(!part||l.part===part)&&(!query||String(l.n)===query.trim()||l.title.toLowerCase().includes(query.toLowerCase())))
  return <div className="tutor"><div className="page-title"><p>Математика · 3 класс · 34 недели по 4 занятия</p><h1>{title}</h1></div>
    <div className="filters">
      <input placeholder="Номер или тема" aria-label="Номер или тема" value={query} onChange={e=>filter(e.target.value)}/>
      <select aria-label="Часть" value={part} onChange={e=>select(+e.target.value)}><option value="0">Все части</option>{[1,2,3].map(p=><option key={p} value={p}>Часть {p}</option>)}</select>
    </div>
    <section className="card">{filtered.map(l=><Row key={l.n} l={l}/>)}{!filtered.length&&<p>Нет подходящих уроков.</p>}</section>
  </div>
}
export function MathPage({route}:{route:string}){
  read()
  const notice=recoveryNotice()
  return <>{notice&&<p role="status">{notice}</p>}<Content route={route}/></>
}

function Content({route}:{route:string}){
  const journal=read()
  const done=lessons.filter(l=>journal.sessions[l.n]?.done)
  const next=nextLesson(journal)
  const match=route.match(/^\/lessons\/g3-(\d+)$/)
  if(match&&lessons[+match[1]-1])return <Tutor key={route} lesson={lessons[+match[1]-1]}/>
  if(route==='/library')return <Library/>
  if(route.startsWith('/tests'))return <Catalog title="Проверочные и разборы" list={checks.flatMap(t=>[t,lessons[t.n]])}/>
  if(route.startsWith('/homework'))return <Catalog title="Закрепление · задачи со звёздочкой в пройденных уроках" list={done}/>
  if(route==='/results'||route==='/achievements')return <div className="tutor">
    <h1>Завершено {done.length} из 136</h1>
    <section className="card"><h2>История занятий</h2>
      {!journal.reports.length&&<p>Здесь появятся пройденные уроки.</p>}
      {[...journal.reports].reverse().map(r=><div key={r.date}><small>{new Date(r.date).toLocaleString('ru-RU')}</small><Row l={lessons[r.lesson-1]}/></div>)}
    </section>
  </div>
  if(route.startsWith('/lessons'))return <Catalog title="Мои уроки" list={lessons}/>
  const percent=Math.round(done.length*100/lessons.length)
  return <>
    <div className="welcome"><div><p>Математика · 3 класс</p><h1>Продолжим учиться?</h1><span>Соломон Борисович</span></div><div className="teacher-avatar">СБ</div></div>
    <section className="hero-card"><div><span className="badge">{next?'Урок '+next.n:'Все уроки пройдены'}</span><h2>{next?.title??'Можно повторить любую тему'}</h2><p>Углублённый уровень · в своём темпе</p></div><button onClick={()=>navigate(next?url(next.n):'/lessons')}>{!next?'К урокам':journal.sessions[next.n]?'Продолжить':'Начать урок'}</button></section>
    <div className="dashboard-grid"><section className="card progress-card"><div className="section-heading"><h2>Мой прогресс</h2><span className="badge">{percent}%</span></div>
      <div className="progress"><i style={{width:percent+'%'}}/></div><p>Пройдено {done.length} из 136 уроков</p></section>
      <section className="card"><h2>Последнее занятие</h2>{journal.reports.length?<Row l={lessons[journal.reports.at(-1)!.lesson-1]}/>:<p>Завершённых уроков пока нет.</p>}</section></div>
    <section className="card"><div className="section-heading"><h2>Ближайшие занятия</h2><a href={routePath('/lessons')} className="text-link">Все занятия</a></div>
      {lessons.filter(l=>!journal.sessions[l.n]?.done).slice(0,4).map(l=><Row key={l.n} l={l}/>)}</section>
  </>
}
