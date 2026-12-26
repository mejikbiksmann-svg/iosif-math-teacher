import {createServer} from 'node:http'
import WebSocket,{WebSocketServer} from 'ws'
import course from '../src/course/course.json' with {type:'json'}
import {bridge,model,reservation} from './bridge.mjs'

const path='/api/lesson-voice'
const hardSeconds=120
const maxMicros=3000000
const isId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{16,96}$/.test(v)
const safeOrigin=o=>typeof o==='string'&&new URL(o).protocol==='https:'&&new URL(o).origin===o

// Only this server-side factory has access to the project credential.
function openProvider(key,safetyId){
  return new WebSocket('wss://api.openai.com/v1/realtime?model='+model,{
    headers:{Authorization:'Bearer '+key,'OpenAI-Safety-Identifier':safetyId},
    handshakeTimeout:7000,followRedirects:false,perMessageDeflate:false,maxPayload:512*1024
  })
}

export function startRealtime({enabled=false,origin,authorize,claim,port=0,apiKey,
  zeroRetention=false,childSafetyApproved=false,pricingConfirmed=false,testProvider}={}){
  if(enabled!==true)return null
  if(!safeOrigin(origin)||typeof authorize!=='function'||typeof claim!=='function'||
     zeroRetention!==true||childSafetyApproved!==true||pricingConfirmed!==true)
    throw Error('Private HTTPS, session guard, consent, ZDR, safety and pricing checks required')
  if(testProvider ? (apiKey!==undefined||typeof testProvider!=='function') :
    (typeof apiKey!=='string'||!apiKey.trim()))throw Error('Choose one transport')
  const wss=new WebSocketServer({noServer:true,maxPayload:1024,perMessageDeflate:false})
  const server=createServer({maxHeaderSize:8192,headersTimeout:5000,requestTimeout:6000},(_,res)=>{
    res.writeHead(404,{'Cache-Control':'no-store'});res.end()
  })
  const sessions=new Map()
  server.maxConnections=8
  let live=true,attempts=0,reset=Date.now()+60000
  server.on('upgrade',async(req,socket,head)=>{
    const h=req.headers
    const ctrl=new AbortController()
    const reject=()=>{ctrl.abort();socket.destroy()}
    socket.on('error',reject)
    socket.once('close',()=>ctrl.abort())
    if(Date.now()>=reset){reset=Date.now()+60000;attempts=0}
    if(!live||req.method!=='GET'||req.url!==path||h.origin!==origin||!h.cookie||
       h['sec-websocket-protocol']||h['sec-fetch-site']&&h['sec-fetch-site']!=='same-origin'||
       ++attempts>20)return reject()
    const timer=setTimeout(reject,3500)
    try{
      const id=await authorize(h.cookie,ctrl.signal)
      if(!live||ctrl.signal.aborted||!isId(id)||sessions.has(id)||sessions.size>=3)return reject()
      wss.handleUpgrade(req,socket,head,client=>{
        let provider,link,lease,watchdog,pulse,question,stage='select',ended=false
        const end=()=>{
          if(ended)return
          ended=true;ctrl.abort()
          sessions.delete(id)
          clearTimeout(watchdog);clearInterval(pulse)
          lease?.revoked?.removeEventListener?.('abort',end)
          provider?.terminate()
          client.terminate()
        }
        sessions.set(id,end)
        client.on('error',end);client.on('close',end)
        const deadline=(ms)=>{clearTimeout(watchdog);watchdog=setTimeout(end,ms)}
        deadline(10000)
        function send(target,value){
          if(ended)return
          if(target.readyState!==WebSocket.OPEN||target.bufferedAmount>256000)return end()
          target.send(Buffer.isBuffer(value)?value:JSON.stringify(value))
        }
        const down=value=>send(client,value)
        client.on('message',async (raw,binary)=>{
          if(ended)return
          try{
            if(stage==='stream'){
              if(Date.now()>=lease.expiresAt)return end()
              if(binary)return link.audio(raw)
              return link.heard(JSON.parse(raw.toString()))
            }
            if(binary)return end()
            const msg=JSON.parse(raw.toString())
            if(stage==='select'){
              if(msg.type!=='select'||Object.keys(msg).length!==4||msg.accept!==true||
                !Number.isInteger(msg.lesson)||!Number.isInteger(msg.index))return end()
              const lesson=course[msg.lesson-1]
              question=lesson?.questions[msg.index]?.text
              if(!question||lesson.kind==='test'||msg.index===lesson.questions.length-1)return end()
              stage='checking'
              // Trusted host consumes a single-use grant and atomically reserves
              // its entire ceiling from the household budget before activation.
              lease=await claim(id,{lesson:msg.lesson,index:msg.index},ctrl.signal)
              if(ended)return
              const ttl=lease?.expiresAt-Date.now()
              if(!lease||(!testProvider&&!isId(lease.safetyId))||lease.consent!==true||!Number.isSafeInteger(lease.expiresAt)||ttl<=0||
                ttl>hardSeconds*1000||!(lease.revoked instanceof AbortSignal)||lease.revoked.aborted||
                !Number.isSafeInteger(lease.micros)||lease.micros<reservation||lease.micros>maxMicros)return end()
              lease.revoked.addEventListener('abort',end,{once:true})
              deadline(ttl)
              stage='approved'
              down({type:'approved',ttl});return
            }
            if(stage!=='approved'||msg.type!=='start'||Object.keys(msg).length!==1||
               lease.revoked.aborted||Date.now()>=lease.expiresAt)return end()
            stage='stream'
            provider=testProvider?testProvider():openProvider(apiKey,lease.safetyId)
            let alive=true
            client.on('pong',()=>{alive=true})
            pulse=setInterval(()=>{
              if(!alive||client.readyState!==WebSocket.OPEN)return end()
              alive=false;client.ping();down({type:'pulse'})
            },5000)
            link=bridge({question,budget:lease.micros,up:event=>send(provider,event),down,finish:end})
            provider.on('error',end);provider.on('close',end)
            provider.on('message',(data,isBinary)=>{
              if(ended)return
              try{
                if(isBinary||Date.now()>=lease.expiresAt)return end()
                link.event(JSON.parse(data.toString()))
              }catch{end()}
            })
          }catch{end()}
        })
      })
    }catch{reject()}finally{clearTimeout(timer)}
  })
  server.listen(port,'127.0.0.1')
  return {server,shutdown(){
    live=false
    for(const close of sessions.values())close()
    wss.close();server.close()
  }}
}
