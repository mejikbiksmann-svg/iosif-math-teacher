import { useEffect, useState } from 'react'
import { chapter, lessons, read, type Lesson } from './model'

type Source = 'book'|'workbook'
type DocumentFile={id?:string;edition:string; file:File}
type Binding={page:number; exercise:string;edition:string}
const label={book:'Учебник',workbook:'Рабочая тетрадь'}
const catalog='https://peterson.institute/catalogs/materials/uchebniki-uchebnye-posobiya-1-4-uu/'
const docKey=(s:Source,part:number)=>s+'-'+part
const paperKey=(s:Source,n:number)=>'paper-'+s+'-'+n
const linkKey=(s:Source,n:number)=>s+'-lesson-'+n
async function local<T>(key:string,write?:T):Promise<T|undefined>{
  const db=await new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open('math-private-grade3',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('library')
    req.onerror=()=>reject(req.error);req.onsuccess=()=>resolve(req.result)
  })
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('library',write===undefined?'readonly':'readwrite')
    const store=tx.objectStore('library')
    const req=write===undefined?store.get(key):store.put(write,key)
    tx.oncomplete=()=>{db.close();resolve(write??req.result)}
    tx.onabort=()=>{db.close();reject(tx.error)}
  })
}
export function SourceLink({lesson:l,source:s,onPick}:{lesson:Lesson;source:Source;onPick?:(input:{file:File;page:number;scope:string})=>void}){
  const [paper,setPaper]=useState<Binding>()
  useEffect(()=>{
    let active=true
    local<Binding>(paperKey(s,l.n)).then(value=>{if(active)setPaper(value)}).catch(()=>{})
    return ()=>{active=false}
  },[s,l])
  const [binding,set]=useState<{url:string;meta:Binding;book:DocumentFile}>()
  useEffect(()=>{
    let disposed=false,url=''
    Promise.all([local<DocumentFile>(docKey(s,l.part)), local<Binding>(linkKey(s,l.n))]).then(([book,meta])=>{
      if(!disposed&&book&&meta&&book.edition===meta.edition){
        url=URL.createObjectURL(book.file)
        set({url,meta,book})
      }
    }).catch(()=>{})
    return ()=>{disposed=true;if(url)URL.revokeObjectURL(url)}
  },[l,s])
  return <div className="source">{label[s]} · {chapter(l)} · {binding?
    <a target="_blank" rel="noopener noreferrer" href={binding.url+'#page='+binding.meta.page}>Открыть PDF · {binding.meta.edition} · лист {binding.meta.page} {binding.meta.exercise}</a>:
    'PDF не привязан'}
    {binding&&onPick&&<button onClick={()=>onPick({file:binding.book.file,page:binding.meta.page,
      scope:['grade3.pdf',s,l.n,binding.meta.page,binding.book.id??binding.book.file.lastModified].join('-')})}>PDF на доску</button>}{paper&&<div>На бумаге · {paper.edition} · с. {paper.page} · {paper.exercise}. Проверит взрослый.</div>}<br/>Здесь {s==='book'?'авторское объяснение по теме':'авторская практика'}. Страницы и задания издания выбирает взрослый.</div>
}

function BindingForm({lesson:l,source:s}:{lesson:Lesson;source:Source}){
  const [message,setMessage]=useState('')
  const [doc,setDoc]=useState<DocumentFile>()
  const [meta,setMeta]=useState<Binding>()
  const [ready,setReady]=useState(false)
  useEffect(()=>{
    Promise.all([local<DocumentFile>(docKey(s,l.part)),local<Binding>(linkKey(s,l.n))]).then(([d,m])=>{
      setDoc(d);if(m?.edition===d?.edition)setMeta(m);setReady(true)
    }).catch(()=>setMessage('Хранилище PDF недоступно.'))
  },[s,l])
  return <form className="binding" onSubmit={async e=>{
    e.preventDefault()
    const f=new FormData(e.currentTarget)
    const file=f.get('file') as File
    const edition=String(f.get('edition')).trim()
    const page=Number(f.get('page'))
    const exercise=String(f.get('exercise')).trim()
    try{
      if(file.size){
        if(!edition||file.type!=='application/pdf'||(await file.slice(0,5).text())!=='%PDF-')throw Error()
        if(doc&&!confirm('Заменить PDF этой части для всех её занятий? Проверь привязки страниц.'))return
        const next={edition,file,id:crypto.randomUUID()}
        await local(docKey(s,l.part),next);setDoc(next)
      } else if(!doc||edition!==doc.edition)throw Error()
      await local(linkKey(s,l.n),{edition,page,exercise})
      setMessage('Сохранено на этом устройстве.')
    }catch{setMessage('Проверь PDF, издание и свободное место. Сохранение не завершено.')}
  }}>
    <strong>{label[s]}</strong>
    {l.part===1&&<small><a href={s==='book'?'https://prosv.ru/product/matematika-3-klass-uchebnik-v-3-chastyah-chast-1-uglublyonnii-uroven01/':'https://prosv.ru/product/matematika-3-klass-rabochaya-tetrad-k-uchebniku-uglublyonnogo-urovnya-v-3-chastyah-chast-101/'} target="_blank" rel="noreferrer">Сверить у издателя</a> · ISBN {s==='book'?'978-5-09-140320-6':'978-5-09-128687-8'}. Введите данные своего экземпляра.</small>}
    {ready&&<>
      <label>Издание или ISBN <input name="edition" required defaultValue={doc?.edition}/></label>
      <label>Личный PDF части {l.part} {doc?'· уже есть':''}<input name="file" type="file" required={!doc} accept="application/pdf"/></label>
      <label>Номер листа PDF <input name="page" type="number" min="1" required defaultValue={meta?.page}/></label>
      <label>Задание или пометка <input name="exercise" defaultValue={meta?.exercise}/></label>
      <button>Привязать к уроку {l.n}</button>
    </>}<span role="status">{message}</span>
  </form>
}

function PaperForm({lesson:l,source:s}:{lesson:Lesson;source:Source}){
  const [paper,set]=useState<Binding|null>()
  const [message,note]=useState('')
  const key=paperKey(s,l.n)
  useEffect(()=>{
    local<Binding|null>(key).then(p=>set(p??null)).catch(()=>note('Нет доступа к хранилищу.'))
  },[key])
  async function write(next:Binding|null){
    try{
      await local(key,next)
      set(next);note(next?'Записано на устройстве.':'Привязка снята.')
    }catch{note('Не удалось сохранить номер.')}
  }
  return <details>
    <summary>{label[s]} · бумажный экземпляр</summary>
    {paper!==undefined&&<form key={JSON.stringify(paper)} className="binding" onSubmit={e=>{
      e.preventDefault()
      const data=new FormData(e.currentTarget)
      const edition=String(data.get('edition')).trim(),exercise=String(data.get('exercise')).trim()
      if(!edition||!exercise){note('Укажите издание и задание.');return}
      void write({edition,exercise,page:Number(data.get('page'))})
    }}>
      <label>Издание или ISBN <input required name="edition" maxLength={80} defaultValue={paper?.edition}/></label>
      <label>Печатная страница <input required type="number" name="page" min="1" max="9999" defaultValue={paper?.page}/></label>
      <label>Номер задания <input required name="exercise" maxLength={48} defaultValue={paper?.exercise}/></label>
      <button>Записать с экземпляра</button>
      {paper&&<button type="button" onClick={()=>write(null)}>Снять привязку</button>}
    </form>}
    <span role="status">{message}</span>
  </details>
}

function Parent(){
  const [n,setN]=useState(1)
  const l=lessons[n-1]
  const {reports}=read()
  return <>
    <h2>Отчёты на этом устройстве</h2>
    {!reports.length&&<p>Пока нет завершённых занятий.</p>}
    {[...reports].reverse().map(r=><details key={r.date}>
      <summary>{new Date(r.date).toLocaleString('ru-RU')} · {r.topic}</summary>
      <p>{r.understanding}</p>
      <p>Пройдено — {r.covered.map(i=>lessons[i-1].title).join(', ')}</p>
      <p>Самостоятельно с первой попытки — {r.independent.join(', ')||'—'}. С подсказкой — {r.assisted.join(', ')||'—'}. Ошибки в шагах — {r.errors.join(', ')||'—'}.</p>
      {r.attempts.map(t=><p key={t.step}>{t.step+1}. {lessons[t.skill-1].title} · ошибок {t.errors}, подсказок {t.hints}</p>)}
      <p>Повторить — {r.repeat.map(i=>lessons[i-1].title).join(', ')||'нет отмеченных затруднений'}</p>
      <p>Далее по плану — {r.next?lessons[r.next-1].title:'курс завершён'}</p>
    </details>)}
    <h2>Мои материалы</h2>
    <p>Используйте законно полученные файлы одной редакции. Укажите номер листа в PDF, включая обложку. Файлы хранятся только в этом браузере. Внешние задания проверяет взрослый. Для личных файлов нужен отдельный доверенный сайт или локальная установка. В общем предпросмотре используйте только тестовые PDF.</p>
    <select aria-label="Привязка урока" value={n} onChange={e=>setN(+e.target.value)}>{lessons.map(t=><option key={t.n} value={t.n}>{t.n}. {t.title}</option>)}</select>
    <p>{chapter(l)}</p>
    <div className="detail-grid"><BindingForm key={'a'+n} lesson={l} source="book"/><BindingForm key={'b'+n} lesson={l} source="workbook"/></div>
    <p>Без PDF можно сверить номер на бумаге и записать его отдельно. Чужие решения и тексты заданий сюда не вносите.</p>
    <div className="detail-grid"><PaperForm key={'p'+n} lesson={l} source="book"/><PaperForm key={'w'+n} lesson={l} source="workbook"/></div>
  </>
}

export function Library(){
  const [open,setOpen]=useState(false)
  const [info,setInfo]=useState('')
  const slot='math.parent.code'
  return <section className="card tutor">
    <h1>Библиотека · 3 класс</h1>
    <p>Л. Г. Петерсон · Углублённый уровень · Просвещение</p>
    <a href={catalog+'138/'} target="_blank" rel="noreferrer">Учебник</a> · <a href={catalog+'161/'} target="_blank" rel="noreferrer">Рабочая тетрадь</a>
    <h2>Родителю</h2>
    {open?<><button onClick={()=>setOpen(false)}>Закрыть раздел</button><Parent/></>:
      <form onSubmit={async e=>{
        e.preventDefault()
        const pin=String(new FormData(e.currentTarget).get('pin'))
        try{
          const digest=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(pin))
          const hash=Array.from(new Uint8Array(digest)).join('-')
          const saved=localStorage.getItem(slot)
          if(!saved)localStorage.setItem(slot,hash)
          if(!saved||saved===hash)setOpen(true)
          else setInfo('Код не подошёл.')
        } catch {setInfo('Откройте приложение через HTTPS или localhost и разрешите локальное хранение.')}
      }}>
        <p>При первом входе задайте местный код от 6 цифр. Код защищает от случайного открытия. Данные не зашифрованы, используйте личный профиль браузера. Очистка данных сайта удалит историю и файлы.</p>
        <input aria-label="Код родителя" type="password" autoComplete="off" name="pin" inputMode="numeric" pattern="[0-9]{6,}" required/>
        <button>Войти</button><p role="status">{info}</p>
      </form>}
  </section>
}
