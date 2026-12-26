import type {Mark} from './marks'

export function TeacherLayer({marks}:{marks:Mark[]}){
  return <g data-teacher="" aria-label="Схема учителя" pointerEvents="none" stroke="#245bb5" strokeWidth={3}>
    {marks.map(({kind,left,right,sign},i)=><g key={i} transform={'translate(330 '+(355+i*70)+')'}>
      {kind==='rectangle'&&<rect width="200" height="50" rx="3" fill="none"/>}
      {kind==='circle'&&<circle cx="30" cy="25" r="24" fill="none"/>}
      {kind==='line'&&<path d="M0 16V40 M0 28H230 M230 16V40" fill="none"/>}
      {kind==='dots'?Array.from({length:+left},(_,j)=><circle key={j} cx={15+j*32} cy={25} r={9} fill="#245bb5"/>):
        <text x={kind==='expression'?0:245} y={35} fill="#245bb5" fontSize={26} stroke="none" fontWeight={600}>
          {kind==='expression'?[left,sign,right,'=','?'].join(' '):left}
        </text>}
    </g>)}
  </g>
}
