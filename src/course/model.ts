import course from './course.json'
import keys from './keys.json'

export type Lesson = typeof course[number]
export const lessons = course
export const url = (n:number) => '/lessons/g3-'+n
export const checks = lessons.filter(l=>l.kind==='test')
export const chapter = (l:Lesson) => 'Часть '+l.part+' · '+(l.book==='Повторение'?l.book:'урок '+l.book)
export const stages = ['Проверим идею','Попробуем','Задача','Проверка понимания']
export type Attempt = {step:number; skill:number; errors:number; hints:number; solved:boolean}
export type Summary = {
  date:string; lesson:number; topic:string; covered:number[]; independent:number[];
  assisted:number[]; errors:number[]; understanding:string; repeat:number[]; next:number|null; attempts:Attempt[]
}
export type Session = {step:number; attempts:Attempt[]; done:boolean; updated:number; bonus?:boolean; order?:number[]}
export type Journal = {sessions:Record<number,Session>; reports:Summary[]}
const slot='math.grade3.v1'
export const fresh=():Session=>({step:0,attempts:[],done:false,updated:0})
let memory:Journal={sessions:{},reports:[]}
export function read():Journal {
  if(volatile)return memory
  try {
    const value=JSON.parse(localStorage.getItem(slot)??'null')
    if(value?.sessions && Array.isArray(value.reports))memory=value
  } catch { /* use current session */ }
  return memory
}
let volatile=false
export function save(n:number, session:Session, report?:Summary){
  const journal=volatile?memory:read()
  memory={sessions:{...journal.sessions,[n]:{...session,updated:Date.now()}},reports:report?[...journal.reports,report]:journal.reports}
  try {localStorage.setItem(slot,JSON.stringify(memory));volatile=false;return true}
  catch {volatile=true;return false}
}
export function nextLesson(j:Journal){
  const recent=lessons.filter(l=>j.sessions[l.n]&&!j.sessions[l.n].done).sort((a,b)=>j.sessions[b.n].updated-j.sessions[a.n].updated)
  return recent[0]??lessons.find(l=>!j.sessions[l.n]?.done)
}
const unique=(values:number[])=>[...new Set(values)]
export function summarize(l:Lesson,s:Session):Summary{
  const {attempts}=s
  const topics=(a:Attempt[])=>unique(a.map(t=>t.skill))
  const repeat=topics(attempts.filter(t=>t.hints||t.errors))
  return {date:new Date().toISOString(),lesson:l.n,topic:l.title,covered:topics(attempts.filter(t=>t.solved)),
    independent:attempts.filter(t=>t.solved&&!t.hints&&!t.errors).map(t=>t.step+1),
    assisted:attempts.filter(t=>t.hints).map(t=>t.step+1),
    errors:attempts.filter(t=>t.errors).map(t=>t.step+1),repeat,attempts,
    understanding:repeat.length?'Задания решены после разбора. Нужна повторная проверка.':'Все обязательные ответы верны с первой попытки без подсказок.',
    next:l.n<lessons.length?l.n+1:null}
}
const digits='ноль один два три четыре пять шесть семь восемь девять десять одиннадцать двенадцать тринадцать четырнадцать пятнадцать шестнадцать семнадцать восемнадцать девятнадцать'.split(' ')
const tens='ноль десять двадцать тридцать сорок пятьдесят шестьдесят семьдесят восемьдесят девяносто'.split(' ')
const hundreds='ноль сто двести триста четыреста пятьсот шестьсот семьсот восемьсот девятьсот'.split(' ')
export function normalize(raw:string){
  const value=raw.trim().toLowerCase().replace(/[.!?]$/,'').replace(/^ответ\s+/,'')
  if(/^[0-9\s]+$/.test(value))return String(Number(value.replace(/\s/g,'')))
  if(['да','нет'].includes(value))return value
  let sum=0,group=0,last=1000
  for(const word of value.split(/\s+/)){
    if(/^тысяч(а|и)?$/.test(word)&&!sum){sum=(group||1)*1000;group=0;last=1000;continue}
    const unit=word==='одна'?1:word==='две'?2:digits.indexOf(word)
    const num=Math.max(unit,tens.indexOf(word)*10,hundreds.indexOf(word)*100)
    if(num<0||num>=last||(!num&&value!=='ноль'))return ''
    group+=num
    last=num>=100?100:num>=20?10:0
  }
  return String(sum+group)
}
// Static checks are not a security boundary. Keys never enter the lesson model, history, speech or DOM.
export function correct(n:number,i:number,input:string){
  return !!input.trim() && normalize(input)===keys[n-1][i]
}
export function required(l:Lesson){return l.questions.length-1}
