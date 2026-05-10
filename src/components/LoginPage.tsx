import React, { useState, useEffect } from 'react'
import { Eye, EyeOff, LogIn, AlertCircle, Clock, ShieldAlert } from 'lucide-react'
import { Button } from './ui/Button'

interface LoginPageProps {
  error: string
  loading: boolean
  onLogin: (username: string, password: string, remember: boolean) => Promise<boolean>
  onClearError: () => void
}

export const LoginPage: React.FC<LoginPageProps> = ({ error, loading, onLogin, onClearError }) => {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [remember, setRemember] = useState(false)
  const [showPass, setShowPass] = useState(false)
  const [attempts, setAttempts] = useState(0)
  const [lockUntil, setLockUntil] = useState(0)
  const [remaining, setRemaining] = useState(0)

  useEffect(() => {
    if (lockUntil <= Date.now()) return
    const interval = setInterval(() => {
      const left = Math.ceil((lockUntil - Date.now()) / 1000)
      if (left <= 0) {
        setLockUntil(0)
        setRemaining(0)
        clearInterval(interval)
      } else {
        setRemaining(left)
      }
    }, 500)
    return () => clearInterval(interval)
  }, [lockUntil])

  const isLocked = lockUntil > Date.now()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLocked || loading) return
    if (!username.trim() || !password) return

    const ok = await onLogin(username.trim(), password, remember)
    if (!ok) {
      const next = attempts + 1
      setAttempts(next)
      if (next >= 5) {
        setLockUntil(Date.now() + 30_000)
        setAttempts(0)
      }
    } else {
      setAttempts(0)
    }
  }

  return (
    <div className="min-h-screen bg-pln-gradient flex flex-col items-center justify-center px-5 relative overflow-hidden">

      {/* Decorative circles */}
      <div className="absolute -top-24 -right-24 h-64 w-64 rounded-full bg-white/5 pointer-events-none" />
      <div className="absolute -bottom-16 -left-16 h-48 w-48 rounded-full bg-white/5 pointer-events-none" />
      <div className="absolute top-1/3 right-8 h-20 w-20 rounded-full bg-white/4 pointer-events-none" />

      <div className="relative w-full max-w-sm animate-slide-up">

        {/* Logo + branding (above card) */}
        <div className="text-center mb-8">
          <div className="inline-flex items-center justify-center h-20 w-20 rounded-3xl bg-white/15 backdrop-blur-sm mb-5 p-3 ring-1 ring-white/20">
            <img src="/logo-harpro.png" alt="Logo" className="h-full w-full object-contain" />
          </div>
          <h1 className="text-white text-2xl font-extrabold tracking-tight uppercase leading-tight">
            Report ULTG SBS
          </h1>
          <p className="text-white/55 text-xs mt-1.5 uppercase tracking-widest font-medium">
            UPT Surabaya
          </p>
        </div>

        {/* Card */}
        <div className="bg-white rounded-3xl shadow-card-lg overflow-hidden">
          {/* Card top accent */}
          <div className="h-1 bg-gradient-to-r from-pln-blue-light via-white/40 to-pln-blue" />

          <form onSubmit={handleSubmit} className="px-6 py-6 space-y-4">
            <p className="text-sm font-semibold text-gray-700">Masuk ke Sistem</p>

            {/* Error / Locked */}
            {(error || isLocked) && (
              <div className="flex items-start gap-2.5 bg-red-50 border border-red-100 rounded-2xl px-3.5 py-3 animate-scale-in">
                {isLocked
                  ? <ShieldAlert className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                  : <AlertCircle className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />}
                <p className="text-sm text-red-700 leading-snug">
                  {isLocked
                    ? `Terlalu banyak percobaan. Coba lagi dalam ${remaining} detik.`
                    : error}
                </p>
              </div>
            )}

            {/* Username */}
            <div>
              <label className="field-label">Username</label>
              <input
                type="text"
                autoComplete="username"
                placeholder="admin"
                value={username}
                onChange={e => { setUsername(e.target.value); onClearError() }}
                disabled={isLocked || loading}
                className="field-input"
              />
            </div>

            {/* Password */}
            <div>
              <label className="field-label">Password</label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={e => { setPassword(e.target.value); onClearError() }}
                  disabled={isLocked || loading}
                  className="field-input pr-11"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPass(s => !s)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-300 hover:text-gray-500 transition-colors"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Remember */}
            <label className="flex items-center gap-2.5 cursor-pointer select-none py-0.5">
              <div className="relative">
                <input
                  type="checkbox"
                  checked={remember}
                  onChange={e => setRemember(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="h-4 w-4 rounded border-2 border-gray-200 peer-checked:bg-pln-blue peer-checked:border-pln-blue transition-colors flex items-center justify-center">
                  {remember && (
                    <svg className="h-2.5 w-2.5 text-white" viewBox="0 0 12 10" fill="none">
                      <path d="M1 5l3.5 4L11 1" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  )}
                </div>
              </div>
              <span className="text-sm text-gray-600">
                Ingat saya <span className="text-gray-400 font-normal">(30 hari)</span>
              </span>
            </label>

            {/* Submit */}
            <Button
              type="submit"
              variant="primary"
              size="lg"
              fullWidth
              loading={loading}
              disabled={isLocked || !username.trim() || !password}
              icon={!loading ? <LogIn className="h-4 w-4" /> : undefined}
            >
              {loading ? 'Memverifikasi...' : 'Masuk'}
            </Button>

            {/* Attempt warning */}
            {attempts > 0 && attempts < 5 && !isLocked && (
              <div className="flex items-center justify-center gap-1.5 text-xs text-amber-600 animate-fade-in">
                <Clock className="h-3 w-3" />
                {5 - attempts} percobaan tersisa sebelum kunci sementara
              </div>
            )}
          </form>
        </div>

        {/* Footer */}
        <p className="text-center text-white/35 text-xs mt-6 tracking-wide">
          Sistem Internal PLN &mdash; Akses Terbatas
        </p>
      </div>
    </div>
  )
}
