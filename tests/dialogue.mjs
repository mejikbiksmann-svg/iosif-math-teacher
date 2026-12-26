import {test} from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import {startDialogue} from '../server/dialogue.mjs'
import {isTurn, testCoach, privateCoach, checkedReply, phases, moves} from '../src/course/coaching.ts'

const origin='https://lesson.example'
const turn={phase:'choose',move:'second'}
const authorize=cookie=>cookie==='session=synthetic'
const headers={'content-type':'application/json',origin,cookie:'session=synthetic','x-lesson-protocol':'1'}

async function setup(t,overrides={}){
  const server=startDialogue({enabled:true,origin,authorize,...overrides})
  await once(server,'listening')
  t.after(()=>server.close())
  assert.equal(server.address().address,'127.0.0.1')
  const url='http://127.0.0.1:'+server.address().port+'/api/lesson-dialogue'
  return (data=turn,h={},extra='')=>fetch(url+extra,{method:'POST',headers:{...headers,...h},body:JSON.stringify(data)})
}

test('server has no implicit activation, unauthenticated provider or insecure public origin',()=>{
  assert.equal(startDialogue(),null)
  assert.throws(()=>startDialogue({enabled:true,origin}))
  assert.throws(()=>startDialogue({enabled:true,authorize,origin:'http://example.org'}))
})

test('only the permitted cues can pass a turn, with no answer or grading payload',async()=>{
  const ctrl=new AbortController()
  for(const phase of phases)for(const move of moves){
    const request={phase,move}
    const result=await testCoach.respond(request,ctrl.signal)
    assert.deepEqual(checkedReply(request,result),result)
    assert.throws(()=>checkedReply(request,{...result,solved:true}))
    assert.throws(()=>checkedReply(request,{cue:'answer'}))
  }
  assert.throws(()=>checkedReply({phase:'choose',move:'solution'},{cue:'method'}))
  assert.equal(isTurn({...turn,name:'x'}),false)
  ctrl.abort()
  await assert.rejects(testCoach.respond(turn,ctrl.signal))
})

test('loopback session guard, strict schema, safe multi-turn branching',async t=>{
  const send=await setup(t)
  for(const [data,h,expected,path] of [
    [turn,{cookie:''},401],[turn,{cookie:'bad'},403],[turn,{origin:'https://other.example'},403],
    [turn,{'x-lesson-protocol':'0'},403],[turn,{'content-type':'audio/webm'},415],
    [turn,{},404,'?name=x'],[{...turn,transcript:'test'}, {},400],[['a'],{},400],
    ['z'.repeat(200),{},413],[{phase:'bogus',move:'first'},{},400]
  ])assert.equal((await send(data,h,path)).status,expected)
  let phase='choose'
  for(const [move,cue] of [['second','method'],['first','reason'],['first','drawing'],['second','verify']]){
    const response=await send({phase,move})
    assert.equal(response.headers.get('cache-control'),'no-store')
    assert.equal(response.headers.get('access-control-allow-origin'),null)
    assert.deepEqual(await response.json(),{cue})
    phase=cue
  }
})

test('reject untrusted teacher output, abort timeouts and fail closed on verifier errors',async t=>{
  const poisoned=await setup(t,{adapter:{respond:()=>({cue:'method',text:'unsafe'})}})
  const response=await poisoned()
  assert.equal(response.status,503)
  assert.deepEqual(await response.json(),{})
  const broken=await setup(t,{authorize(){throw Error('session expired')}})
  assert.equal((await broken()).status,503)
  let aborted=false
  const slow=await setup(t,{timeout:100,adapter:{respond:(_,signal)=>new Promise(resolve=>{
    signal.addEventListener('abort',()=>{aborted=true;resolve({cue:'method'})})
  })}})
  assert.equal((await slow()).status,504)
  assert.ok(aborted)
})

test('browser transport sends only two codes and refuses redirects, HTML or unknown fields',async t=>{
  const signal=new AbortController().signal
  let response=Response.json({cue:'method'})
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    assert.equal(url,'/api/lesson-dialogue')
    assert.equal(init.mode,'same-origin')
    assert.equal(init.redirect,'error')
    assert.equal(init.referrerPolicy,'no-referrer')
    assert.deepEqual(JSON.parse(init.body),turn)
    return response
  })
  assert.deepEqual(await privateCoach.respond(turn,signal),{cue:'method'})
  for(response of [Response.json({cue:'method',text:'unsafe'}),new Response('html'),new Response(null,{status:401})])
    await assert.rejects(privateCoach.respond(turn,signal))
  await assert.rejects(privateCoach.respond({...turn,answer:3},signal))
})
