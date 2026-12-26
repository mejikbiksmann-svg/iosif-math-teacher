import worklet from './pcm.js?url&no-inline'
import {safeMark,type Mark} from './marks'

type Config={
  lesson:number;index:number;question:string
  message:(line:string)=>void;mark:(action:Mark)=>void
  assisted:()=>void;ended:()=>void
}

export function connect(config:Config){
  if(!window.isSecureContext||location.protocol!=='https:')throw Error('Private HTTPS required')
  const ctx=new AudioContext({sampleRate:24000,latencyHint:'interactive'})
  const nodes=new Set<AudioBufferSourceNode>()
  let socket:WebSocket|undefined,stream:MediaStream|undefined,processor:AudioWorkletNode|undefined
  let state:'starting'|'selecting'|'permission'|'waiting'|'active'|'off'='starting'
  let item='',timeline:{start:number;frames:number}[]=[],endTime=0
  let deadline=0,pulse=0
  const timeout=window.setTimeout(()=>close(true),15000)
  function silence(){
    const heard=ctx.getOutputTimestamp?.()?.contextTime??ctx.currentTime
    let samples=0
    for(const part of timeline)samples+=Math.max(0,Math.min(part.frames,Math.floor((heard-part.start)*24000)))
    for(const node of nodes){node.stop();node.disconnect()}
    nodes.clear();timeline=[];endTime=0;item=''
    return Math.floor(samples/24)
  }
  function close(error=false){
    if(state==='off')return
    state='off'
    clearTimeout(timeout);clearTimeout(deadline);clearTimeout(pulse)
    document.removeEventListener('visibilitychange',hide)
    window.removeEventListener('pagehide',hidePage)
    stream?.getTracks().forEach(t=>t.stop())
    if(processor){processor.port.onmessage=null;processor.disconnect();processor.port.close()}
    silence()
    void ctx.close().catch(()=>{})
    socket?.close()
    if(error)config.ended()
  }
  function hide(){if(document.hidden)hidePage()}
  function hidePage(){close(true)}
  function transmit(data:ArrayBuffer|string){
    if(!socket||socket.readyState!==WebSocket.OPEN||socket.bufferedAmount>48000)return close(true)
    socket.send(data)
  }
  function sound(bytes:ArrayBuffer){
    if(state!=='active'||!item||!bytes.byteLength||bytes.byteLength%2||
      bytes.byteLength>300000||endTime>ctx.currentTime+25||timeline.length>1500)return close(true)
    const view=new DataView(bytes)
    const frames=bytes.byteLength/2
    const buf=ctx.createBuffer(1,frames,24000)
    const samples=buf.getChannelData(0)
    for(let i=0;i<frames;i++)samples[i]=view.getInt16(2*i,true)/32768
    const node=ctx.createBufferSource()
    node.buffer=buf;node.connect(ctx.destination)
    const start=Math.max(ctx.currentTime+0.015,endTime)
    endTime=start+buf.duration
    timeline.push({start,frames})
    nodes.add(node)
    node.onended=()=>{
      nodes.delete(node)
      if(state==='active'&&!nodes.size)config.message('Я слушаю. Говори своими словами.')
    }
    node.start(start)
  }
  async function microphone(){
    await ctx.audioWorklet.addModule(worklet)
    if(state!=='permission')return
    const media=await navigator.mediaDevices.getUserMedia({audio:{channelCount:1,echoCancellation:true,noiseSuppression:true},video:false})
    if(state!=='permission'){media.getTracks().forEach(t=>t.stop());return}
    stream=media
    const track=media.getAudioTracks()[0]
    if(!track||track.readyState!=='live'||ctx.state!=='running')return close(true)
    track.onended=()=>close(true)
    track.onmute=()=>close(true)
    processor=new AudioWorkletNode(ctx,'lesson-microphone',{numberOfInputs:1,numberOfOutputs:1,outputChannelCount:[1]})
    processor.onprocessorerror=()=>close(true)
    processor.port.onmessage=({data})=>{
      if(state==='active')transmit(data)
    }
    ctx.createMediaStreamSource(stream).connect(processor)
    processor.connect(ctx.destination)
    state='waiting'
    config.message('Микрофон открыт. Жду готовности учителя.')
    transmit(JSON.stringify({type:'start'}))
  }
  function receive({data}:MessageEvent){
    if(state==='off')return
    try{
      if(data instanceof ArrayBuffer)return sound(data)
      if(typeof data!=='string'||data.length>1024)return close(true)
      const msg=JSON.parse(data)
      if(msg.type==='approved'&&state==='selecting'){
        if(!Number.isInteger(msg.ttl)||msg.ttl<=0||msg.ttl>120000)return close(true)
        deadline=window.setTimeout(()=>close(true),msg.ttl)
        state='permission'
        config.message('Разреши доступ к микрофону для этого разговора.')
        void microphone().catch(()=>close(true))
        return
      }
      if(msg.type==='pulse'&&(state==='waiting'||state==='active')){
        clearTimeout(pulse);pulse=window.setTimeout(()=>close(true),12000)
        return
      }
      if(msg.type==='ready'&&state==='waiting'){
        if(!pulse)pulse=window.setTimeout(()=>close(true),12000)
        state='active';clearTimeout(timeout)
        config.message('Микрофон открыт. Можно говорить и перебивать.')
        return
      }
      if(state!=='active')return close(true)
      if(msg.type==='interrupt'){
        const ms=silence()
        if(msg.item)transmit(JSON.stringify({type:'heard',item:msg.item,ms}))
        config.message('Слушаю тебя.')
      }else if(msg.type==='audio'&&typeof msg.item==='string'){
        item=msg.item;timeline=[]
        config.assisted()
        config.message('Говорит учитель. Можно перебить.')
      }else if(msg.type==='mark'){
        const mark=safeMark(msg.mark,config.question)
        if(!mark)return close(true)
        config.assisted();config.mark(mark)
      }else close(true)
    }catch{close(true)}
  }
  document.addEventListener('visibilitychange',hide)
  window.addEventListener('pagehide',hidePage)
  ctx.onstatechange=()=>{if(state==='active'&&ctx.state!=='running')close(true)}
  async function begin(){
    if(ctx.sampleRate!==24000||!ctx.audioWorklet||document.hidden)throw Error('unsupported audio')
    await ctx.resume()
    if(state!=='starting')return
    state='selecting'
    socket=new WebSocket('wss://'+location.host+'/api/lesson-voice')
    socket.binaryType='arraybuffer'
    socket.onopen=()=>{if(state==='selecting')transmit(JSON.stringify({
      type:'select',lesson:config.lesson,index:config.index,accept:true
    }))}
    socket.onmessage=receive
    socket.onerror=socket.onclose=()=>close(true)
  }
  void begin().catch(()=>close(true))
  return ()=>close()
}
