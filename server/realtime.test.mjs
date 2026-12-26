import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once,EventEmitter} from 'node:events'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import WebSocket from 'ws'
import {bridge,configuration,reservation,model} from './bridge.mjs'
import {startRealtime} from './realtime.mjs'
import {safeMark} from '../src/realtime/marks.ts'

const question='Найди сумму 12 и 6'
const synthetic={kind:'expression',left:'12',right:'6',sign:'+'}
function exercise(budget=2000000){
  const out=[],student=[]
  let stopped=false
  const rt=bridge({question,budget,up:m=>out.push(m),down:m=>student.push(m),finish:()=>{stopped=true}})
  const event=(type,payload={})=>rt.event({type,...payload})
  const created=id=>event('response.created',{response:{id}})
  const done=(id,status='completed',output=[])=>event('response.done',{response:{id,status,output,usage:{input_tokens:150,output_tokens:70}}})
  event('session.created')
  const setup=out[0]
  assert.deepEqual(setup,configuration(question))
  event('session.updated',{session:{...setup.session,model}})
  return {rt,event,created,done,student,out,stopped:()=>stopped}
}
test('VAD cuts queued audio, truncates by heard samples, suppresses stale deltas and starts only after commit',()=>{
  const {rt,event,created,done,student,out,stopped}=exercise()
  assert.equal(out.at(-1).type,'response.create')
  created('r1')
  const delta={response_id:'r1',item_id:'i1',content_index:0,delta:Buffer.alloc(48000).toString('base64')}
  event('response.output_audio.delta',delta)
  assert.equal(student.at(-1).length,48000)
  rt.audio(Buffer.alloc(960))
  assert.equal(out.at(-1).type,'input_audio_buffer.append')
  event('input_audio_buffer.speech_started')
  event('response.output_audio.delta',delta)
  assert.deepEqual(student.at(-1),{type:'interrupt',item:'i1'})
  done('r1','cancelled')
  event('input_audio_buffer.speech_stopped');event('input_audio_buffer.committed')
  assert.equal(out.filter(x=>x.type==='response.create').length,1)
  rt.heard({type:'heard',item:'i1',ms:310})
  assert.deepEqual(out.at(-2),{type:'conversation.item.truncate',item_id:'i1',content_index:0,audio_end_ms:310})
  assert.equal(out.at(-1).type,'response.create')
  created('r2')
  event('response.output_audio.delta',delta)
  assert.equal(student.filter(Buffer.isBuffer).length,1)
  done('r2')
  assert.equal(stopped(),false)
})
test('tool invocation allows only complete bounded marks, cannot erase, grade, write arbitrary numbers or inject HTML',()=>{
  for(const bad of [{...synthetic,correct:true},{...synthetic,kind:'clear'},{...synthetic,left:'18'},
    {...synthetic,sign:'='},{...synthetic,left:'<script>'},null,{},[]]){
    assert.equal(safeMark(bad,question),null)
    const {created,done,student,out}=exercise()
    created('r')
    done('r','completed',[{type:'function_call',name:'draw',call_id:'foo',arguments:JSON.stringify(bad)}])
    assert.ok(!student.some(x=>x.type==='mark'))
    assert.equal(out.at(-2).item.output,'{"accepted":false}')
  }
  const {created,done,student,out}=exercise()
  created('r')
  done('r','completed',[{type:'function_call',name:'draw',arguments:JSON.stringify(synthetic),call_id:'tool1'}])
  assert.deepEqual(student.at(-1),{type:'mark',mark:synthetic})
  assert.equal(out.at(-2).item.type,'function_call_output')
  assert.equal(out.at(-1).response.tool_choice,'none')
})
test('cost reserve, protocol errors, missing usage and audio limits fail closed',()=>{
  const x=exercise(reservation)
  x.created('r');x.done('r');x.event('input_audio_buffer.committed')
  assert.ok(x.stopped())
  assert.equal(x.out.filter(a=>a.type==='response.create').length,1)
  for(const fire of [
    r=>r.rt.audio(Buffer.alloc(2000)),
    r=>r.rt.heard({type:'response.create'}),
    r=>r.event('error'),
    r=>{r.created('r');r.event('response.done',{response:{id:'r'}})},
    r=>{for(let i=0;i<80;i++)r.rt.audio(Buffer.alloc(960))}
  ]){
    const r=exercise();fire(r);assert.ok(r.stopped())
  }
})
test('real worklet code frames 24 kHz PCM16 little endian with no passthrough',()=>{
  let Processor
  vm.runInNewContext(readFileSync(new URL('../src/realtime/pcm.js',import.meta.url),'utf8'),{
    AudioWorkletProcessor:class {},registerProcessor:(_,p)=>{Processor=p}
  })
  const worklet=new Processor()
  const frames=[]
  worklet.port={postMessage:data=>frames.push(data)}
  const input=new Float32Array(128);input.set([1,-1,0.5])
  for(let i=0;i<8;i++)worklet.process([[input]])
  assert.equal(frames.length,2)
  assert.equal(frames[0].byteLength,960)
  assert.deepEqual([...new Uint8Array(frames[0]).slice(0,6)],[255,127,1,128,0,64])
})

const origin='https://private.example'
const accept={type:'select',lesson:1,index:0,accept:true}
async function fixture(t,overrides={}){
  const called=[],providers=[]
  const revoked=new AbortController()
  const options={
    enabled:true,origin,zeroRetention:true,childSafetyApproved:true,pricingConfirmed:true,
    authorize:async c=>c==='session=synthetic'?'opaque_account_key':false,
    claim:async (id,ref)=>{called.push({id,ref});return {micros:2000000,consent:true,revoked:revoked.signal,expiresAt:Date.now()+60000}},
    testProvider(){
      const p=new EventEmitter()
      p.readyState=1;p.bufferedAmount=0
      p.send=s=>p.emit('sent',JSON.parse(s))
      p.terminate=()=>{p.ended=true}
      p.recv=obj=>p.emit('message',Buffer.from(JSON.stringify(obj)),false)
      providers.push(p)
      queueMicrotask(()=>p.recv({type:'session.created'}))
      p.on('sent',msg=>{
        if(msg.type==='session.update'){
          p.setup=msg
          p.recv({type:'session.updated',session:{...msg.session,model}})
        }
      })
      return p
    },
    ...overrides
  }
  const service=startRealtime(options)
  await once(service.server,'listening')
  t.after(()=>service.shutdown())
  const address=service.server.address()
  assert.equal(address.address,'127.0.0.1')
  const dial=(cookie='session=synthetic',site=origin)=>new WebSocket('ws://127.0.0.1:'+address.port+'/api/lesson-voice',{origin:site,headers:{cookie}})
  return {dial,revoked,providers,called}
}
const read=async client=>JSON.parse((await once(client,'message'))[0].toString())

test('no default listener, strict enablement, no upgrade for unauthenticated or foreign origins',{timeout:4000},async t=>{
  assert.equal(startRealtime(),null)
  assert.throws(()=>startRealtime({enabled:true,origin}))
  const f=await fixture(t)
  for(const args of [['bad'],['session=synthetic','https://foreign.example']]){
    const ws=f.dial(...args)
    await once(ws,'error')
    assert.notEqual(ws.readyState,1)
  }
  assert.equal(f.providers.length,0)
})
test('private loopback with injected upstream, interruption, rejection of client event forgery and revocation',{timeout:5000},async t=>{
  const f=await fixture(t)
  const client=f.dial()
  await once(client,'open')
  client.send(JSON.stringify(accept))
  assert.equal((await read(client)).type,'approved')
  assert.equal(f.providers.length,0)
  client.send('{"type":"start"}')
  assert.equal((await read(client)).type,'ready')
  const p=f.providers[0]
  assert.equal(f.called.length,1)
  assert.deepEqual(f.called[0].ref,{lesson:1,index:0})
  const setup=JSON.stringify(p.setup)
  assert.match(setup,/Сколько не хватает/)
  assert.doesNotMatch(setup,/opaque_account_key|keys.json|47 \+ 6|attempts|session=|reports/)
  const frame=once(p,'sent')
  client.send(Buffer.alloc(960))
  assert.equal((await frame)[0].type,'input_audio_buffer.append')
  const incoming=read(client)
  p.recv({type:'input_audio_buffer.speech_started'})
  assert.equal((await incoming).type,'interrupt')
  const closed=once(client,'close')
  f.revoked.abort()
  await closed
  assert.ok(p.ended)
  for(const msg of [{...accept,lesson:19},{...accept,accept:false},{...accept,text:'forbidden'}, {type:'response.create'}]){
    const denied=f.dial();await once(denied,'open')
    const closed=once(denied,'close')
    denied.send(JSON.stringify(msg));await closed
  }
  assert.equal(f.providers.length,1)
})
test('expired or insufficient grant never connects to provider',{timeout:4000},async t=>{
  for(const extra of [{expiresAt:Date.now()-1},{micros:1},{consent:false},{expiresAt:Date.now()+900000}]){
    const f=await fixture(t,{claim:async()=>({expiresAt:Date.now()+60000,micros:2000000,consent:true,revoked:new AbortController().signal,...extra})})
    const ws=f.dial();await once(ws,'open')
    const closed=once(ws,'close')
    ws.send(JSON.stringify(accept));await closed
    assert.equal(f.providers.length,0)
  }
})

import {privateGrants} from './grants.mjs'
import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('single-use HttpOnly permits are bound to one step, revocable and budgeted across restarts',t=>{
  const directory=mkdtempSync(join(tmpdir(),'synthetic-voice-'))
  t.after(()=>rmSync(directory,{recursive:true,force:true}))
  const options={directory,totalMicros:reservation,sessionMicros:reservation}
  const auth=privateGrants(options)
  t.after(auth.revoke)
  const ref={lesson:1,index:0}
  const issue={...ref,parentApproved:true,seconds:60}
  assert.throws(()=>auth.issue({...issue,parentApproved:false}))
  const cookie=auth.issue(issue)
  assert.match(cookie,/Secure; HttpOnly; SameSite=Strict; Path=\//)
  assert.equal(auth.authorize('wrong'),false)
  const id=auth.authorize(cookie.split(';')[0])
  assert.ok(id&&!cookie.includes(id))
  assert.equal(auth.claim(id,{...ref,index:1}),null)
  const lease=auth.claim(id,ref)
  assert.equal(lease.revoked.aborted,false)
  assert.equal(auth.authorize(cookie),false)
  assert.equal(auth.claim(id,ref),null)
  auth.revoke()
  assert.equal(lease.revoked.aborted,true)
  const next=privateGrants(options)
  t.after(next.revoke)
  const second=next.issue(issue)
  assert.equal(next.claim(next.authorize(second),ref),null)
})
test('server closes even an idle client on grant expiry',{timeout:3000},async t=>{
  const f=await fixture(t,{claim:()=>({expiresAt:Date.now()+200,micros:reservation,consent:true,revoked:new AbortController().signal})})
  const client=f.dial()
  await once(client,'open')
  const closed=once(client,'close')
  client.send(JSON.stringify(accept))
  assert.equal((await read(client)).type,'approved')
  client.send('{"type":"start"}')
  await closed
  assert.equal(f.providers.length,1)
  assert.ok(f.providers[0].ended)
})
