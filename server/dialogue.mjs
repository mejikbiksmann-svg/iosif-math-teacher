import { createServer } from 'node:http'
import { isTurn, checkedReply, testCoach } from '../src/course/coaching.ts'

// Mounted only by the private host. Its session verifier must enforce consent,
// expiry and revocation on every request. No provider or session defaults.
export function startDialogue({enabled=false, origin, authorize, adapter=testCoach, port=0, timeout=4000}={}){
  if(enabled!==true)return null
  if(typeof authorize!=='function'||!origin||new URL(origin).protocol!=='https:'||
     new URL(origin).origin!==origin||!Number.isInteger(timeout)||timeout<1||timeout>10000)
    throw Error('Private HTTPS origin, session verifier and bounded timeout required')
  let active=0, remaining=60, reset=Date.now()+60000
  const server=createServer({maxHeaderSize:8192,requestTimeout:6000,headersTimeout:5000}, async (req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('X-Content-Type-Options','nosniff')
    res.setHeader('Connection','close')
    const end=(status,reply)=>{
      if(res.destroyed||res.writableEnded)return
      res.writeHead(status,{'Content-Type':'application/json'})
      res.end(reply ? JSON.stringify(reply) : '{}')
    }
    const h=req.headers
    if(req.url!=='/api/lesson-dialogue'||req.method!=='POST')return end(404)
    if(h.origin!==origin||h['x-lesson-protocol']!=='1'||(h['sec-fetch-site']&&h['sec-fetch-site']!=='same-origin'))return end(403)
    if(!h.cookie)return end(401)
    if(h['content-type']!=='application/json'||h['content-encoding'])return end(415)
    if(!h['content-length']||Number(h['content-length'])>128)return end(413)
    if(Date.now()>=reset){remaining=60;reset=Date.now()+60000}
    if(active>=4||remaining<=0)return end(429)
    active++;remaining--
    const ctrl=new AbortController()
    const timer=setTimeout(()=>{ctrl.abort();end(504)},timeout)
    res.once('close',()=>ctrl.abort())
    try{
      if(await authorize(h.cookie,ctrl.signal)!==true)return end(403)
      if(ctrl.signal.aborted)return
      let body=''
      req.setEncoding('utf8')
      for await(const part of req)body+=part
      let turn
      try{turn=JSON.parse(body)}catch{return end(400)}
      if(!isTurn(turn))return end(400)
      if(ctrl.signal.aborted)return
      const reply=await adapter.respond(Object.freeze(turn),ctrl.signal)
      if(!ctrl.signal.aborted)end(200,checkedReply(turn,reply))
    }catch{end(503)}
    finally{clearTimeout(timer);active--}
  })
  server.maxConnections=12
  server.setTimeout(7000)
  return server.listen(port,'127.0.0.1')
}
