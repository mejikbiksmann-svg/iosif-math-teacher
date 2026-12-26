"""Private build only. No network, microphone, external AI or identifying data."""
import os, ssl, subprocess, tempfile, threading, http.server
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

dist=Path(os.environ.get('VOICE_DIST','dist')).resolve()
# Chromium fetches worklets outside Playwright page interception. Use only
# loopback and a disposable test certificate, never an application credential.
class Static(http.server.SimpleHTTPRequestHandler):
    def __init__(self,*args,**kwargs):
        super().__init__(*args,directory=str(dist),**kwargs)
    def log_message(self,*args):pass
server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Static)
tls=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
with tempfile.TemporaryDirectory() as tmp:
    cert=tmp+'/test.crt'
    key=tmp+'/test.key'
    subprocess.run(['openssl','req','-x509','-newkey','rsa:2048','-nodes','-days','1',
                    '-subj','/CN=localhost','-out',cert,'-keyout',key],check=True,stderr=subprocess.DEVNULL)
    tls.load_cert_chain(cert,key)
server.socket=tls.wrap_socket(server.socket,server_side=True)
threading.Thread(target=server.serve_forever,daemon=True).start()
origin='https://127.0.0.1:'+str(server.server_port)
bootstrap="""
window.framesOut=0
window.mics=0
window.closedMics=0
window.commands=[]
window.closes=0
window.connections=0
window.stops=0
const original=AudioBufferSourceNode.prototype.stop
AudioBufferSourceNode.prototype.stop=function(){
  window.stops++;return original.apply(this,arguments)
}
Object.defineProperty(navigator,'mediaDevices',{value:{
  async getUserMedia(options){
    if(options.video||!options.audio.echoCancellation)throw Error('unexpected constraints')
    window.mics++
    if(window.deny)throw Error('blocked')
    if(window.late)await new Promise(resolve=>window.grant=resolve)
    const context=new AudioContext({sampleRate:24000})
    const source=context.createConstantSource()
    source.offset.value=0
    const out=context.createMediaStreamDestination()
    source.connect(out);source.start()
    await context.resume()
    const track=out.stream.getAudioTracks()[0]
    const stop=track.stop.bind(track)
    track.stop=()=>{window.closedMics++;stop();source.stop();context.close()}
    return out.stream
  }
}})
window.WebSocket=class{
  static OPEN=1
  constructor(url){
    if(url!=='wss://'+location.host+'/api/lesson-voice')throw Error('unsafe destination')
    this.readyState=1;this.bufferedAmount=0
    window.connections++
    window.socket=this
    queueMicrotask(()=>this.onopen())
  }
  receive(event){this.onmessage({data:JSON.stringify(event)})}
  send(data){
    if(data instanceof ArrayBuffer){
      if(data.byteLength!==960)throw Error('bad audio frame')
      window.framesOut++;return
    }
    const message=JSON.parse(data)
    window.commands.push(message)
    if(message.type==='start')queueMicrotask(()=>this.receive({type:'ready'}))
  }
  close(){if(this.readyState!==3){window.closes++;this.readyState=3}}
}
"""
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM'),args=['--no-sandbox'])
    p=browser.new_page(ignore_https_errors=True,viewport={'width':920,'height':1150})
    p.set_default_timeout(7000)
    errors=[]
    p.on('pageerror',lambda exc:errors.append(str(exc)))
    def serve(route):
        req=route.request
        if req.method!='GET' or not req.url.startswith(origin+'/'):
            errors.append('unexpected network');route.abort();return
        route.continue_()
    p.route('**/*',serve)
    p.add_init_script(bootstrap)
    click=lambda name:p.get_by_role('button',name=name,exact=True).click()
    live='Живой разговор · с разрешения родителя'
    start='Включить разговор с OpenAI'
    pause='Пауза · закрыть микрофон'
    back='Завершить и вернуться к заданию'
    def approve():
        p.evaluate("socket.receive({type:'approved',ttl:60000})")
    def connect():
        count=p.evaluate('connections')
        click(start)
        p.wait_for_function('n=>connections===n+1 && commands.at(-1)?.type==="select"',arg=count)
    p.goto(origin+'/dashboard/')
    click('Начать урок');click('Читать без звука')
    p.get_by_label('Ответ',exact=True).fill('3')
    board=p.locator('svg[data-paper]')
    board.scroll_into_view_if_needed()
    box=board.bounding_box()
    p.mouse.move(box['x']+220,box['y']+300);p.mouse.down()
    p.mouse.move(box['x']+360,box['y']+330,steps=5);p.mouse.up()
    ink=board.locator(':scope > path')
    expect(ink).to_have_count(1)
    click(live)
    expect(p.get_by_text('Микрофон выключен.',exact=True)).to_be_visible()
    assert p.evaluate('[mics,connections]')==[0,0]
    connect()
    assert p.evaluate('commands')==[{'type':'select','lesson':1,'index':0,'accept':True}]
    assert p.evaluate('mics')==0
    approve()
    p.wait_for_function('framesOut>2')
    p.evaluate("""()=>{
      socket.receive({type:'audio',item:'test'})
      socket.onmessage({data:new ArrayBuffer(96000)})
      socket.receive({type:'mark',mark:{kind:'expression',left:'50',right:'47',sign:'−'}})
    }""")
    layer=board.locator('[data-teacher]')
    expect(layer).to_contain_text('50 − 47 = ?')
    p.evaluate("socket.receive({type:'interrupt',item:'test'})")
    assert p.evaluate('stops')==1
    heard=p.evaluate('commands.at(-1)')
    assert heard['type']=='heard' and heard['item']=='test' and 0<=heard['ms']<2000
    click(pause)
    assert p.evaluate('[closedMics,closes]')==[1,1]
    connect();approve()
    p.wait_for_function('mics===2 && commands.at(-1).type==="start"')
    p.evaluate("socket.receive({type:'mark',mark:{kind:'erase',left:'?',right:'?',sign:'+'}})")
    expect(p.get_by_text('Связь завершена',exact=False)).to_be_visible()
    expect(ink).to_have_count(1)
    assert p.evaluate('closedMics')==2
    p.evaluate('window.deny=true')
    connect();approve()
    expect(p.get_by_text('Связь завершена',exact=False)).to_be_visible()
    assert p.evaluate('mics')==3
    p.evaluate('window.deny=false;window.late=true')
    connect();approve();p.wait_for_function('!!window.grant')
    click(pause);p.evaluate('window.grant()')
    p.wait_for_function('closedMics===3')
    p.evaluate('window.late=false')
    connect();approve()
    p.wait_for_function('mics===5 && commands.at(-1).type==="start"')
    p.evaluate("window.dispatchEvent(new Event('pagehide'))")
    assert p.evaluate('closedMics')==4
    click(back)
    expect(layer).to_have_count(0)
    expect(ink).to_have_count(1)
    expect(p.get_by_label('Ответ',exact=True)).to_have_value('3')
    state=p.evaluate("JSON.parse(localStorage.getItem('math.grade3.v1')).sessions[1]")
    assert state['step']==0 and state['attempts'][0]['hints']==1 and not state['attempts'][0]['solved']
    click('Проверить');click('К практике')
    p.reload();click('Читать без звука')
    expect(p.locator('main h2')).to_contain_text('47 + 6')
    expect(ink).to_have_count(1)
    expect(layer).to_have_count(0)
    assert p.evaluate('[mics,connections]')==[0,0]
    p.goto(origin+'/lessons/g3-19/')
    click('Читать без звука')
    assert not p.get_by_text(live,exact=True).count()
    assert not errors,errors
    print('Private build, synthetic MediaStream + real AudioWorklet, consent, stop/truncate, denial, late permission, resume, safe board isolation, recovery OK')
    browser.close()
