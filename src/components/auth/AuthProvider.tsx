'use client'

import React, { createContext, useContext, useEffect, useState } from 'react'
import { usePathname } from 'next/navigation'
import { startGoogleOAuth } from '@/lib/supabase-oauth-browser'
import { supabase, auth } from '@/lib/supabase-client'
import { User } from '@supabase/supabase-js'
import { getRedirectPathForRole, type UserRole } from '@/lib/user-roles'
import { PUBLIC_PANEL_ENTRY } from '@/lib/panel-origin'
import { setPanelFromCookie } from '@/lib/panel-oauth-from'
import { getInactivityConfig, getIdleMs, touchPanelActivity, isIdleBeyond, clearPanelActivity } from '@/lib/session-inactivity'
import { prefetchPanelContentOnLogin } from '@/lib/panel-prefetch'

interface AuthContextType {
  user: User | null
  loading: boolean
  isAdmin: boolean
  userRole: UserRole | null
  signIn: (email: string, password: string) => Promise<UserRole>
  signInWithGoogle: (fromPath?: string | null) => Promise<void>
  signUp: (email: string, password: string, nome: string, telefone?: string) => Promise<void>
  signOut: () => Promise<void>
  resetPassword: (email: string) => Promise<void>
  getRedirectPath: () => Promise<string>
}

const AuthContext = createContext<AuthContextType | undefined>(undefined)

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [user, setUser] = useState<User | null>(null)
  const [loading, setLoading] = useState(true)
  const [isAdmin, setIsAdmin] = useState(false)
  const [userRole, setUserRole] = useState<UserRole | null>(null)

  useEffect(() => {
    // abrir uma página é actividade: a hora guardada de uma sessão anterior não termina a que se abre agora
    touchPanelActivity()
    const initializeAuth = async () => {
      const timeout = setTimeout(() => setLoading(false), 800)

      try {
        let session = await auth.getSession()
        // Com cookie de sessão mas sem sessão lida (aba nova ou duplicada: o token pode estar a ser renovado noutro
        // pedido ao mesmo tempo), tenta de novo antes de mostrar o visitante como sem conta
        if (!session?.user && /(?:^|;\s*)sb-[^=]+-auth-token/.test(document.cookie)) {
          for (const espera of [400, 1200]) {
            await new Promise((resolve) => setTimeout(resolve, espera))
            session = await auth.getSession()
            if (session?.user) break
          }
        }
        const currentUser = session?.user || null
        setUser(currentUser)

        if (currentUser) {
          try {
            const role = await auth.getUserRole(currentUser)
            setUserRole(role)
            setIsAdmin(role === 'admin')
            void prefetchPanelContentOnLogin(role)
          } catch (roleError) {
            console.error('AuthProvider: Error getting role:', roleError)
            setUserRole('guest')
            setIsAdmin(false)
          }
        }
      } catch (error) {
        console.error('AuthProvider initializeAuth: Error:', error)
      } finally {
        clearTimeout(timeout)
        setLoading(false)
      }
    }

    initializeAuth()

    const { data: authListener } = supabase.auth.onAuthStateChange((event: any, session: any) => {
      if (event === 'SIGNED_OUT') {
        clearPanelActivity()
        setUser(null)
        setIsAdmin(false)
        setUserRole(null)
        return
      }
      if (session?.user) {
        setUser(session.user)
        if (event === 'SIGNED_IN') {
          touchPanelActivity()
          void auth.getUserRole(session.user).then((role) => {
            setUserRole(role)
            setIsAdmin(role === 'admin')
            void prefetchPanelContentOnLogin(role)
          }).catch(() => undefined)
        }
      }
    })

    return () => {
      authListener.subscription.unsubscribe()
    }
  }, [])

  // Inatividade: 45 min; refresh de sessão Supabase para não expirar token à toa
  useEffect(() => {
    if (!user) return

    const { limitMs, minutes, reason } = getInactivityConfig(pathname)
    let signingOut = false
    let inactivityTimer: number | undefined

    const handleAutomaticSignOut = async () => {
      if (signingOut) return
      // houve actividade noutro separador entretanto: volta a contar a partir dela
      if (!isIdleBeyond(limitMs)) return scheduleInactivityCheck()
      signingOut = true
      try {
        console.log(`Inatividade detectada por ${minutes} minutos. Deslogando utilizador...`)
        clearPanelActivity()
        await auth.signOut('so-este')
        setUser(null)
        setIsAdmin(false)
        setUserRole(null)
        window.location.href = `/login?reason=${reason}`
      } catch (err) {
        console.error('Erro ao efectuar logout por inatividade:', err)
        window.location.href = `/login?reason=${reason}`
      }
    }

    const scheduleInactivityCheck = () => {
      if (inactivityTimer !== undefined) window.clearTimeout(inactivityTimer)
      const remainingMs = Math.max(limitMs - getIdleMs(), 0)
      inactivityTimer = window.setTimeout(() => {
        void handleAutomaticSignOut()
      }, remainingMs)
    }

    const onActivity = () => {
      touchPanelActivity()
      scheduleInactivityCheck()
    }

    // mousemove dispara dezenas de vezes por segundo — sem limitar, cada
    // movimento escrevia no sessionStorage; um intervalo mínimo entre
    // escritas mantém a detecção sem sobrecarregar.
    let lastMouseTouch = 0
    const onMouseMove = () => {
      const now = Date.now()
      if (now - lastMouseTouch < 5_000) return
      lastMouseTouch = now
      onActivity()
    }

    const activityEvents = ['mousedown', 'keydown', 'scroll', 'touchstart', 'click'] as const

    activityEvents.forEach((event) => {
      window.addEventListener(event, onActivity, { passive: true })
    })
    window.addEventListener('mousemove', onMouseMove, { passive: true })

    const onReturnToPage = () => {
      if (document.visibilityState === 'visible' && document.hasFocus()) {
        void handleAutomaticSignOut()
        scheduleInactivityCheck()
      }
    }
    document.addEventListener('visibilitychange', onReturnToPage)
    window.addEventListener('focus', onReturnToPage)

    scheduleInactivityCheck()

    const refreshInterval = window.setInterval(() => {
      if (!isIdleBeyond(limitMs)) {
        void supabase.auth.getSession()
      }
    }, 10 * 60 * 1000)

    return () => {
      if (inactivityTimer !== undefined) window.clearTimeout(inactivityTimer)
      window.clearInterval(refreshInterval)
      activityEvents.forEach((event) => {
        window.removeEventListener(event, onActivity)
      })
      window.removeEventListener('mousemove', onMouseMove)
      document.removeEventListener('visibilitychange', onReturnToPage)
      window.removeEventListener('focus', onReturnToPage)
    }
  }, [user, pathname])

  const signIn = async (email: string, password: string): Promise<UserRole> => {
    try {
      const data = await auth.signIn(email, password)
      let role: UserRole = 'guest'

      if (data.user) {
        try {
          role = await auth.getUserRole(data.user)
          setUserRole(role)
          setIsAdmin(role === 'admin')
        } catch {
          role = 'guest'
          setUserRole(role)
          setIsAdmin(false)
        }
        setUser(data.user)
        touchPanelActivity()
        void prefetchPanelContentOnLogin(role)
      }

      return role
    } catch (error) {
      console.error('AuthProvider signIn: Error:', error)
      throw error
    }
  }

  const signUp = async (email: string, password: string, nome: string, telefone?: string) => {
    try {
      setLoading(true)
      const result = await auth.signUp(email, password, { nome, telefone })

      // Após o registo, tentar criar a conta de email no servidor e sincronizar com Supabase
      try {
        const parts = email.split('@')
        const user = parts[0]
        const domain = parts[1]
        if (user && domain) {
          fetch('/api/email-contas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ domainName: domain, userName: user, password })
          }).then(async res => {
            try {
              const data = await res.json()
              console.log('Email create attempt result:', data)
            } catch {
              console.log('Email create responded (no-json)')
            }
          }).catch(err => console.error('Erro ao chamar /api/email-contas:', err))
        }
      } catch (emailErr) {
        console.error('Erro ao tentar criar conta de email após registo:', emailErr)
      }
    } catch (error) {
      throw error
    } finally {
      setLoading(false)
    }
  }

  const signOut = async () => {
    try {
      setLoading(true)
      await auth.signOut()
      clearPanelActivity()
      setUser(null)
      setIsAdmin(false)
      setUserRole(null)
    } catch (error) {
      throw error
    } finally {
      setLoading(false)
    }
  }

  const resetPassword = async (email: string) => {
    try {
      setLoading(true)
      await auth.resetPassword(email)
    } catch (error) {
      console.error('AuthProvider resetPassword: Error:', error)
      throw error
    } finally {
      setLoading(false)
    }
  }

  const signInWithGoogle = async (fromPath?: string | null) => {
    try {
      setPanelFromCookie(fromPath || PUBLIC_PANEL_ENTRY)

      await startGoogleOAuth()
    } catch (error) {
      console.error('Google OAuth Exception:', error)
      throw error
    } finally {
      setLoading(false)
    }
  }

  const getRedirectPath = async () => {
    if (userRole) return getRedirectPathForRole(userRole)
    return await auth.getRedirectPath(user)
  }

  const value = {
    user,
    loading,
    isAdmin,
    userRole,
    signIn,
    signInWithGoogle,
    signUp,
    signOut,
    resetPassword,
    getRedirectPath
  }

  return (
    <AuthContext.Provider value={value}>
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth() {
  const context = useContext(AuthContext)
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider')
  }
  return context
}

export default AuthProvider
