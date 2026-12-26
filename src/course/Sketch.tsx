import type { Lesson } from './model'

// A worked example stays beside the question even while the pupil pans the large board.
function Diagram({id}:{id:number}){
  const indices=(n:number)=>Array.from({length:n},(_,i)=>i)
  const frame=(drawing:React.ReactNode)=> <svg viewBox="0 0 220 104" width="220" height="104" aria-hidden="true" fill="#225648" stroke="#225648" strokeWidth="2">{drawing}</svg>
  if(id===1)return frame(<>
    {indices(10).map(i=><rect key={i} x={10+20*i} y={28} width="17" height="22" rx="3" fill={i<8?'#97c2b5':'#ffd489'}/>)}
    {indices(5).map(i=><rect key={i} x={10+20*i} y={60} width="17" height="22" rx="3" fill="#ffd489"/>)}
  </>)
  if(id===2)return frame(<>{indices(24).map(i=><circle key={i} cx={43+i%6*26} cy={16+Math.floor(i/6)*24} r={7} fill={i<12?'#aacabe':'#ffce99'}/>)}</>)
  if(id===7||id===9)return frame(<><ellipse cx="93" cy="52" rx="70" ry="44" fill="#cfebdf"/>{id===9&&<circle cx="110" cy="53" r="22" fill="#ffe1aa"/>}<g stroke="none" fontSize="18"><text x="52" y="52">{id===7?'2':'1'}</text><text x="105" y="60">{id===7?'5':'2'}</text><text x="182" y="58">{id===7?'8':'4'}</text>{id===9&&<text x="75" y="83">3</text>}</g></>)
  if([12,13,15,16].includes(id)){
    const [a,b,c]=id===12?['1','2, 4','3']:id===15?['1','3','5']:id===13?['4','2','3']:['5','3','3']
    return frame(<>
      <ellipse cx="78" cy="52" rx="60" ry="46" fill="#a3d8c6" fillOpacity=".7"/>
      <ellipse cx="142" cy="52" rx="60" ry="46" fill="#ffd489" fillOpacity=".55"/>
      <g textAnchor="middle" stroke="none" fontSize="18"><text x="53" y="58">{a}</text><text x="110" y="58">{b}</text><text x="167" y="58">{c}</text></g>
    </>)
  }
  if(id===52||id===53)return frame(<>
    <rect x="16" y="22" width="100" height="24" fill="#97c2b5"/>
    <rect x="16" y="58" width="100" height="24" fill="#97c2b5"/>
    <rect x="116" y="58" width={id===52?60:75} height="24" fill="#ffd489"/>
    <text stroke="none" x="143" y="76">6</text>
  </>)
  if(id===67||id===68||id===70)return frame(<>
    <line x1="110" y1="0" x2="110" y2="104" strokeDasharray="5 5"/>
    {[-1,1].map(s=><g key={s} transform={'translate(110 0) scale('+s+' 1)'}>
      {id===68?<path d="M22 18 L86 84 H22 Z" fill="#a3d8c6"/>:id===67?<><circle cx={66} cy={52} r="6"/><path d="M0 52 H66 M33 46 V58"/></>:<>{[20,50,80].map(y=><circle key={y} cx={50} cy={y} r={6}/>)}<circle cx={0} cy={35} r={5}/><circle cx={0} cy={65} r={5}/></>}
    </g>)}
  </>)
  if(id===76)return frame(<g transform="translate(110 52)"><circle r="49" fill="white"/>{indices(12).map(i=><line key={i} y1="-41" y2="-47" transform={'rotate('+i*30+')'}/>)}<line y2="-38" transform="rotate(120)"/><line strokeWidth="5" y2="-27" transform="rotate(220)"/></g>)
  if(id===92)return frame(<g transform="translate(38 42)">
    {indices(8).map(i=><rect key={i} x={i%4*24} y={Math.floor(i/4)*24} width={24} height={24} fill="#b9decc"/>)}
    <path d="M0 0 L42 -33 H138 L96 0Z" fill="#ffdcaa"/>
    <path d="M96 0 L138 -33 V15 L96 48Z" fill="#8bbcaf"/>
    {[24,48,72].map(x=><path key={x} d={'M'+x+' 0 l42 -33'}/>)}
    <path fill="none" d="M14 -11 H110 V37 M28 -22 H124 V26 M96 24 L138 -9"/>
  </g>)
  if(id===96||id===97)return frame(<g><path d="M10 55 H208"/>{indices(id===96?4:5).map(i=><circle key={i} cx={10+i*(id===96?66:49.5)} cy="55" r="6"/>)}</g>)
  return null
}

export function Sketch({lesson,lines}:{lesson:Lesson;lines:string[]}){
  return <div key={lines.join(' ')} className="sketch"><Diagram id={lesson.n}/><div>
    {lines.map((s,i)=><div key={i} style={{animationDelay:i*.6+'s'}}>{s}</div>)}
  </div></div>
}
