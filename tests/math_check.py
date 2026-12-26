"""Independent arithmetic, equation substitution, story examples and checkpoint oracles."""
from pathlib import Path
import ast
import json
import operator
import re
from fractions import Fraction

lessons = json.loads(Path('src/course/course.json').read_text())
answers = json.loads(Path('src/course/keys.json').read_text())
operations = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul, ast.Div: operator.truediv}

def compute(node):
    if isinstance(node, ast.Constant):
        return Fraction(node.value)
    if isinstance(node, ast.BinOp):
        return operations[type(node.op)](compute(node.left),compute(node.right))
    raise ValueError(node)

def calc(text):
    return compute(ast.parse(text.strip().translate(str.maketrans('×−:', '*-/')), mode='eval').body)

seen=set()
for lesson,keys in zip(lessons,answers,strict=True):
    n=lesson['n']
    for i,(problem,key) in enumerate(zip(lesson['questions'],keys,strict=True)):
        text=problem['text']
        if re.fullmatch(r'[0-9 +−×:()]+',text):
            assert calc(text)==int(key),(n,text,key)
        elif re.fullmatch(r'[0-9 +−×:()х=]+',text) and 'х' in text:
            left,right=text.replace('х',key).split('=')
            assert calc(left)==calc(right),(n,text,key)
        else:
            continue
        seen.add((n,i))
    if lesson['kind']=='repair':
        assert lessons[n-2]['kind']=='test'
        assert [q['skill'] for q in lesson['questions'][:-1]]==[q['skill'] for q in lessons[n-2]['questions'][:-1]]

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
for n,values in checkpoints.items():
    assert list(map(str,values))==answers[n-1],n
    seen.update((n,i) for i in range(len(values)))
for n,values in {
    1:[50-47,47+6,56+18,83-68,91+8-5],
    10:[14//2,14//2*3,32//4*6,45//5*3,36//4*(10-7)],
    52:[14-2,(14-2)//2,(40+8)//2,(100-26)//2,60//2+7],
    70:[2,4*2,5*2+3,(22-4)//2,'нет'],
    92:[5*2,2*3*3,6*4*5,48//(4*3),(3-2)**3],
    106:[42,48//12,18*3//9,4*15//3,(2+6*2//4)*60],
    127:[3,12*1001,1024*15,1234*123,85*(2001-1999)]
}.items():
    assert list(map(str,values))==answers[n-1],n
    seen.update((n,i) for i in range(len(values)))
print('Independent checks:',len(seen),'answers including all',len(checkpoints),'checkpoints')
