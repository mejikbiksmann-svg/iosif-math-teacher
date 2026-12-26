import { normalize } from './model'

// No keys, expected result, student identity, documents, board or history cross this interface.
// The UI owns every state transition, including answer confirmation.
export type Turn = Readonly<{text:string; step:'working'|'solved'|'paused'}>
export type Intent =
  | {type:'pause'|'resume'|'repeat'|'hint'|'explain'|'next'|'unknown'}
  | {type:'answer'; value:string}

export interface LessonDialogue {
  interpret(turn:Turn, signal:AbortSignal): Promise<Intent>
}

const phrases: [Exclude<Intent['type'],'answer'>, RegExp][] = [
  ['pause', /^(пауза|на паузу|поставь на паузу|давай отдохнем|я устал[а]?|хочу отдохнуть|перерыв|стоп)$/],
  ['resume', /^(продолжим|продолжай|давай продолжим|я готова?|сними с паузы)$/],
  ['repeat', /^(повтори( еще раз| вопрос| задание)?|еще раз|скажи еще раз|можно еще раз)$/],
  ['hint', /^(дай (мне )?подсказку|подскажи( мне)?|подсказка|можно подсказку|помоги)$/],
  ['explain', /^(объясни (иначе|по другому|еще раз)|непонятно|мне непонятно|(я )?не (понял[а]?|понимаю)|давай по частям)$/],
  ['next', /^(дальше|идем дальше|следующий шаг|к практике)$/],
]

export const localDialogue: LessonDialogue = {
  async interpret({text},signal) {
    if(signal.aborted || text.length>120)return {type:'unknown'}
    const phrase=text.toLowerCase().replace(/ё/g,'е').replace(/[,.!?;:–—-]+/g,' ')
      .trim().replace(/\s+/g,' ').replace(/^(соломон( борисович)? )?/,'')
      .replace(/^пожалуйста /,'').replace(/ пожалуйста$/,'')
    for(const [type,pattern] of phrases) if(pattern.test(phrase))return {type}
    // Do not turn negative signs or decimal separators into natural numbers.
    const value=text.toLowerCase().trim().replace(/[.!?]$/,'').replace(/^(мой\s+)?ответ\s*[:,]?\s+/,'').trim()
    return value.length<=100 && normalize(value)?{type:'answer',value}:{type:'unknown'}
  },
}
