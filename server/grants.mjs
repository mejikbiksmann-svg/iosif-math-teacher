import {randomBytes} from 'node:crypto'
import {isAbsolute,join} from 'node:path'
import {openSync,closeSync,statSync,readFileSync,writeFileSync} from 'node:fs'
import {reservation} from './bridge.mjs'

const name='__Host-math-voice'
const nonce=()=>randomBytes(32).toString('base64url')

// Single private installation. The authenticated adult's host calls issue()
// in process; this module deliberately exposes no HTTP route for issuance.
// Immutable empty files in a private directory reserve the whole approved
// amount before each connection, including across server restarts.
export function privateGrants({directory,totalMicros,sessionMicros}){
  if(!isAbsolute(directory)||!statSync(directory).isDirectory()||(statSync(directory).mode&0o077)||
     !Number.isSafeInteger(totalMicros)||!Number.isSafeInteger(sessionMicros)||
     sessionMicros<reservation||sessionMicros>3000000||totalMicros<sessionMicros||
     totalMicros>30000000)throw Error('Private ledger directory and explicit spending limits required')
  const config=join(directory,'limits.json')
  try{
    writeFileSync(config,JSON.stringify({sessionMicros,totalMicros,id:nonce()}),{flag:'wx',mode:0o600})
  }catch(e){if(e.code!=='EEXIST')throw e}
  const approved=JSON.parse(readFileSync(config,'utf8'))
  if(approved.sessionMicros!==sessionMicros||approved.totalMicros!==totalMicros||
    !/^[A-Za-z0-9_-]{43}$/.test(approved.id))throw Error('Grant settings changed')
  let active
  const revoke=()=>{
    const old=active
    active=undefined
    if(old){clearTimeout(old.timer);old.controller.abort()}
  }
  function reserve(){
    // For a fixed grant size, one slot per paid session. A change to the
    // approved amount must not reuse the same ledger with different units.
    for(let i=0;i<Math.floor(totalMicros/sessionMicros);i++){
      try{
        const fd=openSync(join(directory,'voice-'+i),'wx',0o600)
        closeSync(fd)
        return true
      }catch(error){if(error.code!=='EEXIST')return false}
    }
    return false
  }
  return {
    issue({parentApproved,lesson,index,seconds}){
      if(parentApproved!==true||!Number.isInteger(lesson)||lesson<1||lesson>136||
         !Number.isInteger(index)||index<0||!Number.isInteger(seconds)||seconds<1||seconds>120)
        throw Error('Explicit adult approval, lesson, question and duration required')
      revoke()
      const token=nonce()
      active={token,id:nonce(),lesson,index,expiresAt:Date.now()+seconds*1000,
        controller:new AbortController(),timer:setTimeout(revoke,seconds*1000),used:false}
      return name+'='+token+'; Max-Age='+seconds+'; Secure; HttpOnly; SameSite=Strict; Path=/'
    },
    revoke,
    authorize(cookie){
      if(!active||active.used||active.expiresAt<=Date.now())return false
      const values=cookie.split(';').map(s=>s.trim()).filter(s=>s.startsWith(name+'='))
      return values.length===1&&values[0]===name+'='+active.token?active.id:false
    },
    claim(id,{lesson,index}){
      if(!active||active.used||id!==active.id||active.expiresAt<=Date.now()||
        lesson!==active.lesson||index!==active.index)return null
      active.used=true
      if(!reserve())return null
      return {safetyId:approved.id,expiresAt:active.expiresAt,micros:sessionMicros,consent:true,revoked:active.controller.signal}
    }
  }
}
