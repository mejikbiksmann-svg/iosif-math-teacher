// Shared by the authenticated gateway and the board. No text/DOM or coordinates
// from the model. Only operands printed in this question can be written.
export const figures=['circle','rectangle','line','dots','expression'] as const
export const signs=['+','−','×',':'] as const
export type Mark={kind:typeof figures[number];left:string;right:string;sign:typeof signs[number]}
export function operands(question:string){
  return ['?',...new Set(question.match(/\d{1,6}/g)??[])]
}

export function safeMark(raw:unknown,question:string):Mark|null{
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==4)return null
  const {kind,left,right,sign}=raw as Mark
  const allowed=operands(question)
  if(!figures.includes(kind)||!signs.includes(sign)||!allowed.includes(left)||!allowed.includes(right))return null
  if(kind==='dots'&&(!Number.isInteger(+left)||+left<1||+left>12))return null
  if(kind!=='expression'&&right!=='?')return null
  return {kind,left,right,sign}
}
