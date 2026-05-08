import { useState, useCallback } from 'react'

// Injected at container start by docker-entrypoint.sh via runtime-config.js
interface PlnConfig {
  username: string
  passwordHash: string // SHA-256 hex
}

declare global {
  interface Window {
    __PLN_CONFIG__?: PlnConfig
  }
}

const SESSION_KEY = 'pln_auth'
const REMEMBER_KEY = 'pln_auth_remember'
const SESSION_TTL = 8 * 60 * 60 * 1000    // 8 hours
const REMEMBER_TTL = 30 * 24 * 60 * 60 * 1000 // 30 days

interface AuthSession {
  username: string
  expiresAt: number
}

async function sha256hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return Array.from(new Uint8Array(buf))
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
}

function loadSession(): AuthSession | null {
  // Check sessionStorage first, then localStorage (remember me)
  for (const store of [sessionStorage, localStorage]) {
    try {
      const raw = store.getItem(SESSION_KEY)
      if (!raw) continue
      const s = JSON.parse(raw) as AuthSession
      if (Date.now() < s.expiresAt) return s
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

  const login = useCallback(async (username: string, password: string, remember: boolean) => {
    setLoading(true)
    setError('')
    try {
      const cfg = window.__PLN_CONFIG__

      // Dev mode: no config injected → allow any login
      if (!cfg) {
        const s: AuthSession = { username, expiresAt: Date.now() + SESSION_TTL }
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(s))
        setSession(s)
        return true
      }

      const hash = await sha256hex(password)

      if (username.trim() !== cfg.username || hash !== cfg.passwordHash) {
        setError('Username atau password salah')
        return false
      }

      const ttl = remember ? REMEMBER_TTL : SESSION_TTL
      const store = remember ? localStorage : sessionStorage
      const s: AuthSession = { username, expiresAt: Date.now() + ttl }
      store.setItem(SESSION_KEY, JSON.stringify(s))
      setSession(s)
      return true
    } finally {
      setLoading(false)
    }
  }, [])

  const logout = useCallback(() => {
    sessionStorage.removeItem(SESSION_KEY)
    localStorage.removeItem(SESSION_KEY)
    localStorage.removeItem(REMEMBER_KEY)
    setSession(null)
    setError('')
  }, [])

  return { isAuthenticated, session, error, loading, login, logout, setError }
}
