"""Independent models of the questions, derived from the statements before loading keys.
The same wording in a repair lesson reuses its source problem's calculation.
"""
from calendar import monthrange
from datetime import date, timedelta
import json
from itertools import permutations
from math import ceil, comb
from pathlib import Path


def only(items):
    (item,) = items
    return item


def count(items):
    return len(set(items))


def digit(n, place):
    return n // place % 10


def smallest_number(digits, bound):
    return min(int(''.join(p)) for p in permutations(digits) if int(''.join(p))>bound)


def time_difference(start_h, start_m, end_h, end_m):
    return (60*(end_h-start_h)+end_m-start_m) % (24*60)


def result(v):
    if isinstance(v,bool):
        return 'да' if v else 'нет'
    assert isinstance(v,int) and v>=0, v
    return str(v)


# Units are cm, g, m, kg, minutes or seconds according to the question.
decade, hundred, thousand = 10, 100, 1000
cm, mm, metre, km, kg, tonne, centner = 100, 10, 100, 1000, 1000, 1000, 100
day, week, year, hour, minute = 24, 7, 12, 60, 60
star = 5
expected = {
    1:[50-47,47+6,56+18,83-68,91+8-5],
    2:[12//3,42//7,56//8,9*6,48//6-48//8],
    3:[count('МАМА'),len({2,4,6}),count([5,7,5,8,7]),count('12130'),count('РОТОРТОРТ')],
    4:[max(range(5)),sum(i%2 for i in range(1,9)),len(range(3,13,3)),min(range(10,100,2)),
       sum(n//10+n%10==4 for n in range(10,100))],
    5:[len(set()),{1,2}=={2,1},only({2,4,6}-{6,2}),{0}==set(),only({2,3,7,9}-{7,3,9})],
    6:[count('22'),count('ЛИМОН'),count(['звезда','круг','круг','ромб']),count('ABCDA'),9-5],
    7:[7 in {3,7},4 in {1,6},sum(x%2 for x in (2,3,6,9,8)),len({1,4,7}&{2,4,5,7}),sum(n%4!=0 for n in range(1,21))],
    8:[6-2,8+3,24-15,30-12,25-(8-3)],
    9:[all(n%2==0 for n in (2,4)),{1,3}<={1,2,4},only(n for n in (3,5,6) if n%2==0),comb(3,1),comb(4,2)],
    10:[14//2,14//2*3,32//4*6,45//5*3,36//4*(10-7)],
    11:[18//3,24//4,16//2-18//3,600//3-100//2,2*(40//5+18//3)],
    12:[only({2,5}&{5,6}),len({1,2}&{3,4}),sum(i>3 and i%2==0 for i in range(2,7)),
        len(set('КРОТ')&set('РОТ')),sum(i%2==i%3==0 for i in range(1,31))],
    13:[1+1,4+3-1,9+8-3,2*7-12,25-(14+12-5)],
    14:[27//3,45//(27//3),63//(28//4),48//(30//5),55//(24//3)],
    15:[2 in ({2}|{4}),len({2,3}|{3,4}),count('СОККОТ'),len(set()|{6,8}),8-5],
    16:[7-2,9-4,10+12-2*3,4+7+2,20-12],
    17:[18*4%10,23*3,5*27,46*7,only(x for x in range(31,40) if x*6==222)],
    18:[3*12,3*12+5,6*18+9,4*32-17,only(x for x in range(29) if 28+x-(28-x)==10)],
    21:[star,3*star,18//star,24%star,max(sticks+(6-sticks)*star for sticks in range(2,7))],
    22:[30%10,6*decade,80//8,3*hundred+5,sum(p[0]!='0' for p in permutations('027'))],
    23:[7042//1000,5*1000+60,23*1000+8,digit(83104,100),str(100*1000+7).count('0')],
    24:[max(999,1000),min(3072,3027),max(12345,12403),min(i for i in range(10) if 5008+i*100>5409),
        smallest_number('0248',4000)],
    25:[605>=650,min([998,990],key=lambda n:abs(1000-n)),12600>=12060,max(3005,3050),len(range(3998,4003))],
    26:[digit(3472,100)*100,7000+80+1,digit(62005,10000)*10000,sum(i!='0' for i in '405090'),4812-4182],
    27:[decade,4305+278,5020-1365,10000-8199,2030-1999],
    28:[100+20,3000-405,6200-400+1350,4000+95-810,2*1250-1800],
    29:[hundred//decade,45*hundred,98765//thousand,12095//hundred,(35*hundred-25*decade)//decade],
    30:[801//100,3270%100,ceil(1201/100),67*100+9,100-2493%100],
    31:[3*4,80-24//3,4*125+30,(320-80)//6+17,9*(8+2)-(9*8+2)],
    32:[100-78,125+36+75,650+297+350,1998+126+2,sum(range(46,55))],
    33:[(700-90)+90,3000-145,3740+1260,8125-490==7735,900+75-75],
    36:[str(42*100).count('0'),208*10,32*1000,5700//57,34000//340],
    37:[20*30//100,70*80,300*40,250*400,min(x for x in range(10,100,10) if x*60>3000)],
    38:[10*40,30*60,40*80-2900,(50-4)*30,10*60-200],
    39:[len(str(600))-len(str(600//10)),8300//100,75000//1000,46000//460,320*10//100],
    40:[120//10,360//60,3200//400,5400//90,(24*10//10)//(10//10)],
    41:[90//10,900//30,1200//20-1200//60,3600//30,600//30+(2400-600)//60],
    42:[cm,5*metre+14,4*km+90,3*mm+5,2*metre-17*10],
    43:[3*km,1000-275,5*km-(2*km+80),4*metre-3*75,len(range(100,km,100))],
    44:[centner,5*kg+9,4*tonne+50,3*tonne//centner,tonne-(8*centner+7)],
    45:[700-100,42-5,3*kg-3*150,(60-4*2)//4,1000-1800//2],
    46:[700<=tonne,12*50,2*tonne-18*80,(400-80)//40,ceil(3*tonne/800)],
    49:[8*7//10,213*3,7*146,2308*6,125*(8-6)],
    50:[len('2300')-len('2300'.rstrip('0')),410*4,3200*7,2050*8,14700//7],
    51:[60*3,1000-4*125,1200-115*week,6*230+25,2010//400],
    52:[14-2,(14-2)//2,(40+8)//2,(100-26)//2,60//2+7],
    53:[8-(8-1-1),(15-9)//2,(42-26)//2,5+5,54//2+4],
    54:[(848//4)//100,639//3,752//4,1728//6,7*128],
    55:[90-6,(84-12)//3,(950-50)//6,(1500-60)//8,5*135+45],
    56:[digit(408//4,10),515//5,824//4,1224//6,8*min(x for x in range(100,1000) if x%10==7)],
    57:[0//5,960//3,780//6,3640//7,450//5-45//5],
    58:[100<=808//4<=999,920//4,1632//8,3050//5,int('2'+'0'+'5')*4],
    59:[min(len(str(x))-len(str(x).rstrip('0')) for x in (3600,90)),7200//80,63000//700,14400//60,80*130],
    60:[100//20,4800//60,3600//90,(6000-1200)//80,3000//50-3000//100],
    61:[False,90%40,350%80,2700%400,max(n for n in range(0,500,10) if n%70==20)],
    62:[75//10,ceil(75/10),430//60,ceil(430/60),60-430%60],
    63:[190>=2*100,270//50,760%90,5*20+19,len(range(30*6,30*7))],
    66:[(3+5)-(0+5)!=3,4,4*3,7-2,(11+4)//3],
    67:[abs(-4),10//2,7-(-7),-0!=0,2*3],
    68:[len('ABC'),abs(-6),4*2,1+2*2,2*(2+2+5)],
    # Square diagonal swaps x and y. A marked corner retains just the diagonal through it.
    # The oblong has only two midlines, the equilateral triangle one axis per vertex.
    69:[True,1+1,len('ABC'),True,1],
    70:[len('AB'),2*4,5*2+3,(22-4)//2,(17-2)%2==0],
    71:[8//2,(0+14)//2,(3+15)//2,12+(12-7),2+16==5+13],
    72:[week,4*week,3*week+5,31//week,2+2*week],
    73:[year,2*day,2*100+17,75//year,5*year-(3*year+8)],
    74:[monthrange(2025,4)[1],len(range(8,13)),(date(2025,7,3)-date(2025,6,28)).days+1,
        (date(2025,9,2)-date(2025,8,30)).days,(date(2025,12,27)+timedelta(days=8)).day],
    75:[minute,3*hour,4*minute+12,250//hour,hour*minute-(58*minute+40)],
    76:[hour//12,9*5,hour-10*5,35//5,2*day],
    77:[time_difference(7,40,8,0),time_difference(8,50,9,15),time_difference(14,35,16,10),
        (48+30)%hour,time_difference(23,20,1,5)],
    78:[cm,832//metre,1250%metre,385//mm,(98*10+25)//metre],
    79:[len('ABCD'),9*4,(2*metre+70)*2,3*metre//2-80,2*5+2*5],
    80:[7,9+9,3*12,8*8,27//3],
    81:[2+5,4*3-6,5*8+3,60-3*7,4*3],
    82:[2*2==4,17%2==0,all(n%2==0 for n in (4,6,9,10)),min(n for n in range(10,100) if not n<15),1*1>1],
    83:[3*4==12,36//6<5,3*11>4*8,19-7,sum(12<a*3<25 for a in range(1,26))],
    84:[9<=9,max(range(12)),50//8,max(a for a in range(30) if a+17<30),len(range(21,38))],
    85:[8-3,29+16,28+67,90-37,100-26-19],
    86:[7*8,7*5-15,50-3*12,4*(25-9),120-(9*7+8)],
    87:[18//3,18//3+2,9*5-7,80-27-16,72//8+3],
    88:[14//2,30//2-9,(20-11)*6,100-15*4,(38//2-3)//2-3],
    91:[4//2,2*(3+6),2*(8+5),44//4,2*(4-4)!=0],
    92:[5*2,2*3*3,6*4*5,48//(4*3),(3-2)**3],
    93:[3*3,36//9,96//(6*4),140//(7*4),72//(3*4)-72//(4*6)],
    94:[0<=8<7,38%5,9*6+4,67//8,6*11+5],
    95:[2*4>=9,ceil(20/5),ceil(53/12),3*7-18,4*6+1],
    96:[1,20//4,63//7,240//4,1 if 60*4>84*3 else 2],
    97:[7*2,45*3,28*6,60*120//hour,2*1/2!=1],
    98:[30//10,120//40,90//18,240//60+2,72//(48//4)],
    99:[8*2,18+(12-6),21//3*5,52//4*7,11*3],
    100:[18//6,56//8,150//3,84//4,60//6-60//12],
    101:[18//3,8*7,16//4*9,72//(45//5),4*9+(14-4*3)],
    102:[2*5,10+4,3*20+2*15,2*80+3*60,(50-2*15)//(4-2)],
    103:[30-18,4*7,350-4*65,(90-30)//3,120//2//2],
    104:[0,2*hour+10,180//60*hour+25,14-9-1,(240//60)*hour+(240//60-1)*10],
    105:[90//30,120//60,160//40-240//80,1 if 90*20<60*45 else 2,(90//30-100//50)*hour],
    106:[42,48//12,18*3//9,4*15//3,(2+6*2//4)*hour],
    109:[34//10,13*12,24*35,126*43,47*100-47],
    110:[2*15,12*25,14*38,3*8*12,20*7],
    111:[2*40,100-63,200-7*23,(500-80)//6,(300-25)//5*3],
    112:[sum(len(n)-len(n.rstrip('0')) for n in ('1400','20')),130*40,120*350,2400*120,320*(500-490)],
    113:[30//2,50-18,(480-210)//3,(300-2*80)//4,200-(350-200)],
    114:[12//2,3*50,9*20-20//10*75,12//4*80-12//6*114,min(50*p+12*(13-p*5) for p in range(13//5+1))],
    115:[345//100,12*111,124*23,136*214,123*(321-311)],
    116:[digit(408,10),32*101,205*18,124*302,(26*300+52)//26],
    117:[15*202>15*200,30*201,312*25==780,225*40,(500-1)*32],
    118:[6*2,35*4,125*12,280//7,8*15],
    119:[5-1,12*4,(9-1)*18,130//(6-1),8-240//40],
    120:[90-50,60//15,(350-110)//40,(150-3*25)//15,(200-3*20)//4],
    123:[5*8,16*20,14*24,270//9,48*3//3],
    124:[3*2,6*15,8*12*4,420//(5*6),12*(8*5-1)],
    125:[8+3,4*(8+3),5*(16+4),((7+9)*6-7*6)//9,18*(12+8)],
    126:[3*4,3*(10-4),8*(25-5),30-36//9,15*18-(15//3)*2],
    127:[len('1000')-1,12*1001,1024*15,1234*123,85*(2001-1999)],
    130:[count('КОЛОКОЛ'),set('246')<=set('2648'),len(set('307')&set('203')),2*17-8,40-5],
    131:[8*metre+9,3*kg+17,5*hour+25,2*(metre+65),240//(8*5)],
    132:[120-45,9*8+56,70//5+7,(103-4)//3,120//6-4],
}


checkpoints={
    19:[len({3,6,9}&{3,5,9}),len(set('МИРРИМ')),48//6*4,7*28,9+9-3,19+16-29],
    34:[43*1000+9,7*1000,9020-1456,4*110-58,3999+156+1001,5207-13*10+2*100],
    47:[304*100,6300//90,6000+45,5*1000+4*100,(1000-760)//40,(200-60)//2],
    64:[327*7,1540//5,410%60,(84-12)//2,630//80,150//2-11],
    89:[2*6,7*60+20,15*60+5-13*60-45,7*11+2,100//4-8,(31-7)//2],
    107:[5*6*3,9*6+7,68//4,7*48,510-6*70,(150+30)//2],
    121:[53*26,134*203,16*45,9*85,(900-420)//60,165//(7-4)*5],
    128:[720//80,3*9*20,14*(8+12),12*(30-5),1302*41,29*48+71*48],
    133:[7070-2089,918//6,86*35,(120-16)//2,12*60+8-10*60-52,(200+42)//2],
    135:[len({4,6,9}|{4,8}),120//6-9,8*6*4,4*72,(620-140)//4,208*304,4*5*6-4*5-3]
}
expected.update(checkpoints)
course=json.loads(Path('src/course/course.json').read_text())
assert len(course)==136
repairs=0
for n,lesson in enumerate(course,1):
    assert n==lesson['n']
    if lesson['kind']=='repair':
        assert n-1 in checkpoints
        assert [q['skill'] for q in lesson['questions'][:-1]]==[q['skill'] for q in course[n-2]['questions'][:-1]]
        values=[]
        for q in lesson['questions']:
            ref=q['skill']
            i=only(i for i,source in enumerate(course[ref-1]['questions']) if source['text']==q['text'])
            values.append(expected[ref][i])
            repairs+=1
        expected[n]=values
    assert len(expected[n])==len(lesson['questions'])

# Compare only after solving all tasks, including every checkpoint and its repair set.
answers=json.loads(Path('src/course/keys.json').read_text())
assert len(answers)==len(expected)==136
errors=[]
total=0
for n,row in expected.items():
    for i,(value,key) in enumerate(zip(row,answers[n-1],strict=True)):
        total+=1
        if result(value)!=key:
            errors.append((n,i+1,course[n-1]['questions'][i]['text'],value,key))
assert total==702
assert not errors,errors
print(f'{total} answers checked, {total-repairs} direct models and {repairs} repeated problems, {len(checkpoints)} checkpoints')
