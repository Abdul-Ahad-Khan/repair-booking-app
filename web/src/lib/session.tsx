import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { setToken, whenSignedOut } from './api'

export interface Staff { token: string; expires: string; name: string; role: string }

interface Session { staff: Staff | null; signIn: (staff: Staff) => void; signOut: () => void }

const SessionContext = createContext<Session>({ staff: null, signIn: () => {}, signOut: () => {} })
const KEY = 'repair-booking.staff'

// sessionStorage: closing the tab signs you out, which suits a shared workshop computer.
const saved = (): Staff | null => {
  try {
    const staff: Staff | null = JSON.parse(sessionStorage.getItem(KEY) ?? 'null')
    return staff && new Date(staff.expires) > new Date() ? staff : null
  } catch {
    return null
  }
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [staff, setStaff] = useState<Staff | null>(() => {
    const found = saved()
    setToken(found?.token ?? null)
    return found
  })

  const session = useMemo<Session>(() => ({
    staff,
    signIn: (next) => {
      sessionStorage.setItem(KEY, JSON.stringify(next))
      setToken(next.token)
      setStaff(next)
    },
    signOut: () => {
      sessionStorage.removeItem(KEY)
      setToken(null)
      setStaff(null)
    },
  }), [staff])

  useEffect(() => whenSignedOut(session.signOut), [session])
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>
}

export const useSession = () => useContext(SessionContext)
