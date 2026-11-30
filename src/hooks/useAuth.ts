import { useState, useCallback } from 'react'

export type UserRole = 'superadmin' | 'admin_ultg' | 'admin_gi' | 'admin_pdkb'

export interface AuthSession {
  token: string
  userId: number
  username: string
  role: UserRole
  expiresAt: number
  full_name: string
  jabatan:   string
  no_induk:  string
  no_hp:     string
  avatar:    string
  gi:        string
  ultg:      string
  subordinateGis?: string
  totp_enabled?: boolean
}

const SESSION_KEY = 'pln_auth_v2'

const LEGACY_ROLE: Record<string, UserRole> = { admin: 'superadmin', user: 'admin_ultg' }

function loadSession(): AuthSession | null {
  for (const store of [sessionStorage, localStorage]) {
    try {
      const raw = store.getItem(SESSION_KEY)
      if (!raw) continue
      const s = JSON.parse(raw) as AuthSession
      if (Date.now() < s.expiresAt) {
        // Migrate old role names stored in browser session
        const mapped = LEGACY_ROLE[s.role as string]
        if (mapped) {
          s.role = mapped
          store.setItem(SESSION_KEY, JSON.stringify(s))
        }
        return s
      }
      store.removeItem(SESSION_KEY)
    } catch { /* ignore */ }
  }
  return null
}

export function useAuth() {
  const [session, setSession] = useState<AuthSession | null>(loadSession)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const isAuthenticated = Boolean(session && Date.now() < session.expiresAt)
  const isAdmin = session?.role === 'superadmin'
  const isAdminGi = session?.role === 'admin_gi'
  const isAdminPdkb = session?.role === 'admin_pdkb'

  const login = useCallback(async (username: string, password: string, remember: boolean): Promise<boolean | { require2fa: true; tempToken: string; username: string }> => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: username.trim(), password, remember }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error ?? 'Login gagal')
        return false
      }
      if (data.require2fa) {
        return { require2fa: true, tempToken: data.tempToken, username: data.username }
      }
      const s = data as AuthSession
      const store = remember ? localStorage : sessionStorage
      store.setItem(SESSION_KEY, JSON.stringify(s))
      setSession(s)
      return true
    } catch {
      setError('Tidak dapat terhubung ke server')
      return false
    } finally {
      setLoading(false)
    }
  }, [])

  const login2fa = useCallback(async (tempToken: string, code: string, remember: boolean): Promise<boolean> => {
    setLoading(true)
    setError('')
    try {
      const res = await fetch('/api/auth/login-2fa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tempToken, code, remember }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        setError(data.error ?? 'Verifikasi 2FA gagal')
        return false
      }
      const s = data as AuthSession
      const store = remember ? localStorage : sessionStorage
      store.setItem(SESSION_KEY, JSON.stringify(s))
      setSession(s)
      return true
    } catch {
      setError('Tidak dapat terhubung ke server')
      return false
    } finally {
      setLoading(false)
    }
  }, [])

  const logout = useCallback(() => {
    if (session?.token) {
      fetch('/api/auth/logout', {
        method: 'POST',
        headers: { Authorization: `Bearer ${session.token}` },
      }).catch(() => {})
    }
    sessionStorage.removeItem(SESSION_KEY)
    localStorage.removeItem(SESSION_KEY)
    setSession(null)
    setError('')
  }, [session?.token])

  const patchSession = useCallback((fields: Partial<Pick<AuthSession, 'full_name' | 'jabatan' | 'no_induk' | 'no_hp' | 'avatar' | 'totp_enabled'>>) => {
    setSession(prev => {
      if (!prev) return prev
      const updated = { ...prev, ...fields }
      for (const store of [sessionStorage, localStorage]) {
        if (store.getItem(SESSION_KEY)) store.setItem(SESSION_KEY, JSON.stringify(updated))
      }
      return updated
    })
  }, [])

  return { isAuthenticated, isAdmin, isAdminGi, isAdminPdkb, session, error, loading, login, login2fa, logout, setError, patchSession }
}
