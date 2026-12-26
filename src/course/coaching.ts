// Shared by the browser and the optional server. Neither side sends or accepts
// arbitrary teacher text, the question, transcripts, answers or grading commands.
export const phases = ['choose','meaning','method','reason','drawing','verify'] as const
export const moves = ['clarify','meaning','method','why','draw','verify','first','second','unknown','attempt','solution'] as const
export const cues = ['choose','meaning','method','reason','drawing','verify','clarify','confirmLocally','decline'] as const

export type Phase = typeof phases[number]
export type Move = typeof moves[number]
export type Cue = typeof cues[number]
export type RequestTurn = Readonly<{phase:Phase; move:Move}>
export type ResponseTurn = Readonly<{cue:Cue}>
export interface CoachAdapter {
  respond(turn: RequestTurn, signal: AbortSignal): Promise<ResponseTurn>
}

function fields(data:unknown, allowed:string[]): data is Record<string,string> {
  if(!data || typeof data!=='object'|| Array.isArray(data))return false
  return Object.keys(data).length===allowed.length && allowed.every(k=>Object.hasOwn(data,k)&&typeof (data as Record<string,unknown>)[k]==='string')
}

export function isTurn(value:unknown):value is RequestTurn {
  return fields(value,['phase','move']) && phases.some(x=>x===value.phase) && moves.some(x=>x===value.move)
}

// First and second refer to the options in the preceding teacher turn.
const choices: Record<Phase,[Cue,Cue]> = {
  choose:['meaning','method'], meaning:['method','drawing'], method:['reason','drawing'],
  reason:['drawing','verify'], drawing:['method','verify'], verify:['meaning','method']
}
export function options({phase,move}:RequestTurn):Cue[]{
  switch(move){
    case 'first':return [choices[phase][0]]
    case 'second':return [choices[phase][1]]
    case 'solution':return ['decline']
    case 'attempt':return ['confirmLocally']
    case 'unknown':return ['clarify']
    case 'why':return ['reason']
    case 'draw':return ['drawing']
    case 'clarify':return phase==='choose'||phase==='drawing'?['choose']:['drawing','choose']
    default:return [move]
  }
}

export function checkedReply(turn:RequestTurn,value:unknown):ResponseTurn {
  if(!fields(value,['cue']))throw Error('invalid reply')
  const cue=options(turn).find(c=>c===value.cue)
  if(!cue)throw Error('unexpected action')
  return {cue}
}

export const testCoach:CoachAdapter={
  async respond(turn,signal){
    signal.throwIfAborted()
    if(!isTurn(turn))throw Error('invalid turn')
    return {cue:options(turn)[0]}
  }
}

export const privateCoach:CoachAdapter={
  async respond(turn,signal){
    if(!isTurn(turn))throw Error('invalid turn')
    const response=await fetch('/api/lesson-dialogue',{
      method:'POST',mode:'same-origin',credentials:'same-origin',referrerPolicy:'no-referrer',
      redirect:'error',cache:'no-store',signal,
      headers:{'Content-Type':'application/json','X-Lesson-Protocol':'1'},
      body:JSON.stringify({phase:turn.phase,move:turn.move})
    })
    if(!response.ok||response.headers.get('content-type')?.split(';')[0]!=='application/json')
      throw Error('dialogue unavailable')
    return checkedReply(turn,await response.json())
  }
}
