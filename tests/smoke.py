"""Run against the static preview, with optional GitHub Pages base URL."""
import os
import json
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

BASE = os.environ.get('BASE', 'http://127.0.0.1:4181/').rstrip('/')+'/'
course = json.loads(Path('src/course/course.json').read_text())
answers = json.loads(Path('src/course/keys.json').read_text())
assert len(course) == len(answers) == 136
for i, (lesson, keys) in enumerate(zip(course,answers),1):
    assert i==lesson['n'] and lesson['part']==(1 if i<=48 else 2 if i<=95 else 3)
    assert all(lesson.get(k) for k in ['book','title','again','board','explain'])
    assert len(lesson['questions'])==len(keys)>=5
    assert all(k.isdigit() or k in ['да','нет'] for k in keys)
    for q in lesson['questions']:
        assert 1<=q['skill']<=i and q['text'].strip() and 'answer' not in q
    assert Path('dist/lessons/g3-'+str(i)+'/index.html').exists()

if 'BASE' not in os.environ:
    import http.server
    import threading
    class Static(http.server.SimpleHTTPRequestHandler):
        def __init__(self,*args,**kwargs):
            super().__init__(*args,directory='dist',**kwargs)
        def log_message(self,*args): pass
    server=http.server.ThreadingHTTPServer(('127.0.0.1',0),Static)
    threading.Thread(target=server.serve_forever,daemon=True).start()
    BASE='http://127.0.0.1:%s/'%server.server_port

with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM'),args=['--no-sandbox'])
    p=browser.new_page(viewport={'width':1024,'height':920},has_touch=True)
    p.set_default_timeout(4500)
    errors=[]
    p.on('pageerror',lambda e: errors.append(str(e)))
    def goto(s):
        p.goto(BASE+s+'/')
        p.wait_for_selector('main h1')
    def click(s):
        p.get_by_role('button',name=s,exact=True).click()
    def submit(v):
        p.get_by_label('Ответ',exact=True).fill(v)
        click('Проверить')
    goto('dashboard')
    click('Начать урок')
    click('Читать без звука')
    assert '/lessons/g3-1' in p.url
    assert not p.locator('body').evaluate('(b)=>b.scrollWidth>innerWidth')
    if os.getenv('SNAP'): p.screenshot(path='../lesson.png',full_page=True)
    submit('100')
    assert 'Пока не сошлось' in p.inner_text('main')
    assert not p.get_by_text('К практике',exact=True).count()
    click('Объясни иначе')
    click('Пауза')
    assert not p.get_by_label('Ответ',exact=True).count()
    click('Продолжить')
    click('Стереть');click('3');click('Проверить');click('К практике')
    p.reload();click('Читать без звука')
    assert '47 + 6' in p.inner_text('main')
    for s,b in [('53','Дальше'),('74','Дальше'),('15','Подвести итог')]:
        submit(s);click(b)
    assert 'Нужна повторная проверка' in p.inner_text('main')
    click('★ Задача для подготовки к 57-й школе')
    submit('94');click('К итогу');click('К следующему уроку')
    assert '/lessons/g3-2' in p.url
    goto('results');assert 'Завершено 1' in p.inner_text('main')
    goto('library')
    assert not p.get_by_text('Отчёты на этом устройстве').count()
    p.get_by_label('Код родителя').fill('654321')
    click('Войти');p.locator('summary').first.click()
    assert 'ошибок 1, подсказок 1' in p.inner_text('main')
    form=p.locator('.binding').first
    form.locator('[name=edition]').fill('Test edition')
    form.locator('[name=file]').set_input_files({'name':'test.pdf','mimeType':'application/pdf','buffer':p.pdf()})
    form.locator('[name=page]').fill('1')
    form.locator('button').click()
    expect(form).to_contain_text('Сохранено')
    goto('lessons/g3-1');click('Пройти ещё раз')
    expect(p.locator('.source a')).to_contain_text('Test edition')
    goto('lessons')
    assert p.locator('.list-row').count()==136
    p.get_by_label('Номер или тема').fill('136')
    p.locator('.list-row').first.click();click('Читать без звука')
    assert '136.' in p.inner_text('h1')
    goto('tests')
    assert p.locator('.list-row').count()==20
    print('Course, history, reports, PDF and lesson routing OK',flush=True)

    goto('board')
    svg=p.locator('[data-paper]')
    svg.scroll_into_view_if_needed()
    if os.getenv('SNAP'):p.screenshot(path='../board.png',full_page=True)
    def event(t,kind,id,x,y):
        svg.evaluate("""(s,[type,kind,id,x,y])=>{
          const r=s.getBoundingClientRect()
          s.dispatchEvent(new PointerEvent('pointer'+type,{pointerType:kind,pointerId:id,clientX:r.left+x,clientY:r.top+y,bubbles:true,cancelable:true,button:0,buttons:type==='up'?0:1,pressure:.8}))
        }""",[t,kind,id,x,y])
    def drag(x,y,x2,y2,kind='pen'):
        for t,a,b in [('down',x,y),('move',x2,y2),('up',x2,y2)]:event(t,kind,11,a,b)
    def view():return [float(x) for x in svg.get_attribute('viewBox').split()]
    def strokes():return svg.locator(':scope > path').count()
    v=view()
    drag(110,220,220,270)
    assert strokes()==1 and 'L' in svg.locator(':scope > path').first.get_attribute('d')
    click('Отменить');assert not strokes()
    click('Вернуть');assert strokes()==1
    drag(150,300,250,350,'touch')
    assert view()[0]<v[0] and strokes()==1
    event('down','touch',1,200,250);event('down','touch',2,300,250)
    event('move','touch',2,400,250)
    assert abs(view()[2]*2-v[2])<1 and strokes()==1
    event('cancel','touch',2,400,250);event('up','touch',1,200,250)
    p.locator('.home-view').click()
    event('down','pen',4,210,270);event('down','touch',6,250,270)
    event('move','touch',6,350,380);event('up','touch',6,350,380)
    event('move','pen',4,230,290);event('cancel','pen',4,230,290)
    assert strokes()==2 and view()==v
    click('Ластик');drag(110,220,130,230)
    assert strokes()==1
    click('Прямоугольник');drag(300,250,450,350)
    rect=svg.locator('g > rect').first
    x=float(rect.get_attribute('x'))
    click('Выделение')
    def mouse(x,y,X,Y):
        r=svg.bounding_box()
        p.mouse.move(r['x']+x,r['y']+y);p.mouse.down()
        p.mouse.move(r['x']+X,r['y']+Y,steps=6);p.mouse.up()
    mouse(355,300,400,307)
    assert float(rect.get_attribute('x'))>x
    click('Удалить выбранное');assert not rect.count()
    click('Стикер');drag(280,300,280,300)
    p.get_by_label('Текст стикера').fill('Тест')
    p.keyboard.press('Tab')
    expect(svg).to_contain_text('Тест')
    click('Удалить выбранное');expect(svg).not_to_contain_text('Тест')
    click('Циркуль');click('Стилус');drag(250,300,250,300)
    assert svg.locator('ellipse').count()==1
    click('Линейка');click('Стилус')
    h=svg.bounding_box()['height']/2
    drag(280,h-24*svg.bounding_box()['width']/v[2],350,h)
    click('Транспортир');click('Стилус')
    drag(350,h-60,390,h-80)
    assert strokes()>=2
    print('Board pointer, touch, pinch, cancellation, shapes and geometry OK',flush=True)

    p.add_init_script("""window.lines=[]
    Object.defineProperty(window,'speechSynthesis',{value:{
      getVoices:()=>[{lang:'ru-RU',localService:true}],cancel:()=>window.stops=(window.stops||0)+1,
      speak:u=>lines.push(u.text)
    }})
    window.SpeechSynthesisUtterance=class {constructor(text){this.text=text}}
    window.SpeechRecognition=class {
      processLocally=false
      abort(){}
      start(){if(!this.processLocally)throw Error('remote')
      if(window.deny)this.onerror({error:'not-allowed'})
      else if(window.delay)window.deliver=t=>this.onresult({results:[[{transcript:t}]]})
      else this.onresult({results:[[{transcript:window.phrase||'три'}]]})}
    }""")
    goto('lessons/g3-1')
    click('Начать с голосом')
    assert 'Здравствуй' in p.evaluate('lines[0]')
    click('Стоп');click('Повторить')
    assert p.evaluate('lines.length')==2
    p.evaluate('window.deny=true')
    click('Ответить голосом');expect(p.locator('main')).to_contain_text('Микрофон закрыт')
    p.evaluate('window.deny=false')
    click('Ответить голосом');assert p.get_by_label('Ответ',exact=True).input_value()=='три'
    click('Проверить');click('К практике')
    for s,b in [('53','Дальше'),('74','Дальше'),('15','Подвести итог')]:
        submit(s);click(b)
    assert 'Спасибо' in p.evaluate('lines.at(-1)')
    assert not errors,errors
    print('Mock local voice, stop/repeat, denied mic, dictation and summary OK')
    # Voice commands are opt-in, consumed once and constrained to the current step.
    def say(text, button='Ответить голосом'):
        p.evaluate('(t)=>window.phrase=t',text)
        click(button)
        expect(p.get_by_role('button',name='Остановить микрофон',exact=True)).to_have_count(0)
    goto('lessons/g3-2')
    click('Начать с голосом')
    say('Соломон Борисович, повтори, пожалуйста!')
    assert 'Сколько троек' in p.evaluate('lines.at(-1)')
    say('дай подсказку')
    assert 'первый шаг' in p.inner_text('main')
    say('объясни иначе')
    assert course[1]['again'] in p.inner_text('main')
    say('я не понял')
    assert course[1]['again'] in p.inner_text('main')
    say('мой ответ: четыре')
    answer=p.get_by_label('Ответ',exact=True)
    expect(answer).to_have_value('четыре')
    say('скажи правильный ответ')
    expect(answer).to_have_value('четыре')
    expect(p.locator('main')).to_contain_text('короткие команды')
    say('пауза')
    expect(answer).to_have_count(0)
    say('ответ 29','Голосовая команда')
    expect(answer).to_have_count(0)
    say('продолжим','Голосовая команда')
    expect(answer).to_have_value('четыре')
    session=p.evaluate("JSON.parse(localStorage.getItem('math.grade3.v1')).sessions[2]")
    assert session['attempts'][0]['hints']==3 and session['attempts'][0]['errors']==0
    assert not session['attempts'][0]['solved']
    click('Проверить')
    say('дальше','Голосовая команда')
    assert '42 : 7' in p.inner_text('main')
    say('ответ шесть')
    expect(answer).to_have_value('шесть')
    p.evaluate('window.delay=true')
    click('Ответить голосом')
    click('Остановить микрофон')
    p.evaluate("window.deliver('девять')")
    expect(answer).to_have_value('шесть')
    p.evaluate('window.delay=false;window.SpeechRecognition=class{start(){window.unsafe=true}};void 0')
    click('Ответить голосом')
    assert not p.evaluate('!!window.unsafe')
    expect(p.locator('main')).to_contain_text('Местное распознавание недоступно')
    print('Commands, pause/resume, confirmation, cancelled and unsupported local speech OK',flush=True)

    # Save drawing and viewport, keep lessons separate, then undo a clear after reload.
    svg.scroll_into_view_if_needed()
    mouse(180,325,340,360)
    assert strokes()==1
    click('Стикер')
    drag(320,250,320,250)
    p.get_by_label('Текст стикера').fill('План')
    p.keyboard.press('Tab')
    drag(180,300,280,355,'touch')
    saved=view()
    p.reload()
    click('Читать без звука')
    expect(p.locator('main h2')).to_contain_text('42 : 7')
    expect(answer).to_have_value('')
    expect(svg).to_contain_text('План')
    assert strokes()==1 and view()==saved
    click('Очистить доску')
    assert strokes()==0
    click('← Мои уроки')
    goto('lessons/g3-3')
    click('Читать без звука')
    svg.wait_for()
    assert strokes()==0 and 'План' not in svg.text_content()
    goto('dashboard')
    click('Продолжить')
    assert '/lessons/g3-3' in p.url
    goto('lessons/g3-2')
    click('Читать без звука')
    svg.wait_for()
    assert strokes()==0
    click('Отменить')
    expect(svg).to_contain_text('План')
    assert strokes()==1
    goto('board')
    expect(svg.locator('ellipse')).to_have_count(1)
    expect(svg).not_to_contain_text('План')
    p.evaluate("localStorage.setItem('math.grade3.v1','{broken')")
    goto('lessons/g3-2')
    expect(p.locator('main')).to_contain_text('запасной копии')
    click('Читать без звука')
    expect(p.locator('main h2')).to_contain_text('42 : 7')
    assert not errors,errors
    print('Saved steps, board, camera, isolation, undo after reload and journal recovery OK',flush=True)

    goto('lessons/g3-19')
    click('Читать без звука')
    for i,key in enumerate(answers[18][:-1]):
        if i==4:
            submit('9876')
        submit(key)
        click('К практике' if i==0 else 'Дальше' if i<4 else 'Подвести итог')
    click('К следующему уроку');click('Читать без звука')
    assert course[19]['questions'][4]['text'] in p.inner_text('main')
    assert 'В прошлой работе' in p.inner_text('main')
    for w,h in [(390,844),(768,1024),(1024,768),(1366,820)]:
        p.set_viewport_size({'width':w,'height':h})
        assert p.evaluate("document.body.scrollWidth <= innerWidth"), w
    assert not errors,errors
    print('Targeted correction and responsive widths OK',flush=True)
    # Simulate local data loss in an isolated test browser only.
    p.evaluate("""async ()=>{
        const db=await new Promise((resolve,reject)=>{
          const r=indexedDB.open('grade3-drawing-v1')
          r.onsuccess=()=>resolve(r.result)
          r.onerror=()=>reject(r.error)
        })
        await new Promise((resolve,reject)=>{
          const tx=db.transaction('sheets','readwrite')
          const store=tx.objectStore('sheets')
          const key='lesson-2-0-work'
          const req=store.get(key)
          req.onsuccess=()=>{
            const previous=req.result.current
            store.put({current:{strokes:null},previous},key)
          }
          tx.oncomplete=resolve
          tx.onabort=()=>reject(tx.error)
        })
        db.close()
    }""")
    goto('lessons/g3-2')
    click('Читать без звука')
    expect(svg).to_contain_text('План')
    expect(p.locator('.draft-note')).to_contain_text('Открыта запасная копия')
    p.evaluate("""()=>{
      localStorage.setItem('math.grade3.v1','{invalid')
      localStorage.setItem('math.grade3.v1.backup','broken')
    }""")
    goto('lessons/g3-3')
    expect(p.locator('main')).to_contain_text('Обе копии')
    click('Читать без звука')
    submit('2')
    click('К практике')
    assert p.evaluate("localStorage.getItem('math.grade3.v1')")=='{invalid'
    assert p.evaluate("localStorage.getItem('math.grade3.v1.backup')")=='broken'
    p.evaluate('localStorage.clear()')
    assert not errors,errors
    print('Drawing fallback and preservation of two unreadable progress copies OK',flush=True)
    if os.getenv('ALL_LESSONS'):
        p.evaluate('localStorage.clear()')
        for n,keys in enumerate(answers,1):
            goto('lessons/g3-'+str(n))
            # The learner can only advance with a correct result, then an explicit action.
            p.evaluate("""async ([keys,n])=>{
                const tick=()=>new Promise(resolve=>setTimeout(resolve,0))
                const button=text=>Array.from(document.querySelectorAll('button')).find(b=>b.textContent===text)
                const press=async text=>{
                    const b=button(text)
                    if(!b||b.disabled) throw Error(n+' missing '+text)
                    b.click(); await tick()
                }
                await press('Читать без звука')
                for(let i=0;i<keys.length-1;i++){
                    const input=document.querySelector('[aria-label="Ответ"]')
                    if(!input)throw Error(n+' '+i+' missing answer')
                    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,keys[i])
                    input.dispatchEvent(new Event('input',{bubbles:true}))
                    await tick()
                    await press('Проверить')
                    await press(i===0?'К практике':i===keys.length-2?'Подвести итог':'Дальше')
                }
                if(!document.querySelector('main').textContent.includes('Итог урока'))throw Error(n+' summary')
                await press('★ Задача для подготовки к 57-й школе')
                for(const digit of ['да','нет'].includes(keys.at(-1))?[keys.at(-1)==='да'?'Да':'Нет']:keys.at(-1))await press(digit)
                await press('Проверить')
                await press('К итогу')
            }""",[keys,n])
        journal=p.evaluate("""JSON.parse(localStorage.getItem('math.grade3.v1'))""")
        assert len(journal['reports'])==136 and all(x['done'] and x['bonus'] for x in journal['sessions'].values())
        assert not errors,errors
        print('136 full lesson sessions, all regular and challenge answers verified in the UI')

    browser.close()
