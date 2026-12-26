// One mono 20 ms frame. No recorder, no pass-through to the speaker.
class LessonMicrophone extends AudioWorkletProcessor {
  constructor(){
    super()
    this.frame=new DataView(new ArrayBuffer(960))
    this.count=0
  }
  process(inputs){
    const samples=inputs[0]?.[0]
    if(!samples)return true
    for(const sample of samples){
      this.frame.setInt16(2*this.count,Math.round(Math.max(-1,Math.min(1,sample))*32767),true)
      if(++this.count===480){
        this.port.postMessage(this.frame.buffer,[this.frame.buffer])
        this.frame=new DataView(new ArrayBuffer(960))
        this.count=0
      }
    }
    return true
  }
}
registerProcessor('lesson-microphone',LessonMicrophone)
