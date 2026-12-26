import { createContext, useContext, useMemo, useState, type ReactNode } from 'react'
import { teachers } from '../data/mock/dashboardData'
import type { AppState, SubjectId } from '../types/dashboard'

interface SubjectContextValue { state: AppState; selectedSubject: SubjectId; setSelectedSubject: (subject: SubjectId) => void }
const SubjectContext = createContext<SubjectContextValue | null>(null)

export function SubjectProvider({ children }: { children: ReactNode }) {
  const [selectedSubject, setSelectedSubject] = useState<SubjectId>(() => {
    try {
      if(window.location.pathname.includes('/lessons/g3-'))return 'mathematics'
      const saved=localStorage.getItem('selectedSubject')
      return saved==='english'||saved==='russian'?saved:'mathematics'
    }catch{return 'mathematics'}
  })
  const select = (subject: SubjectId) => { try{localStorage.setItem('selectedSubject', subject)}catch{/* session only */} setSelectedSubject(subject) }
  const state = useMemo<AppState>(() => ({ selectedSubject, currentRoute: window.location.pathname, activeTeacher: teachers[selectedSubject] }), [selectedSubject])
  return <SubjectContext.Provider value={{ state, selectedSubject, setSelectedSubject: select }}>{children}</SubjectContext.Provider>
}
// eslint-disable-next-line react-refresh/only-export-components
export function useSubject() { const value = useContext(SubjectContext); if (!value) throw new Error('useSubject must be used inside SubjectProvider'); return value }
