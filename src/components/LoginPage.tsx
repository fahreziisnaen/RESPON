import React, { useState, useEffect } from 'react'
import { Eye, EyeOff, LogIn, AlertCircle, Clock } from 'lucide-react'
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

  // Countdown timer for lockout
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
    if (!username.trim() || !password) {
      return
    }

    const ok = await onLogin(username.trim(), password, remember)
    if (!ok) {
      const next = attempts + 1
      setAttempts(next)
      // Lock for 30s after 5 consecutive failures
      if (next >= 5) {
        setLockUntil(Date.now() + 30_000)
        setAttempts(0)
      }
    } else {
      setAttempts(0)
    }
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-pln-blue via-pln-blue-dark to-[#002D6E] flex items-center justify-center px-4">
      {/* Background pattern */}
      <div className="absolute inset-0 opacity-5 pointer-events-none select-none overflow-hidden">
        <div className="absolute top-10 left-10 text-white text-[200px] font-bold leading-none">⚡</div>
        <div className="absolute bottom-10 right-10 text-white text-[150px] font-bold leading-none opacity-50">⚡</div>
      </div>

      <div className="relative w-full max-w-sm animate-slide-up">
        {/* Card */}
        <div className="bg-white rounded-3xl shadow-2xl overflow-hidden">
          {/* Header */}
          <div className="bg-gradient-to-r from-pln-blue to-pln-blue-dark px-8 pt-8 pb-6 text-center">
            <div className="inline-flex items-center justify-center h-20 w-20 rounded-2xl bg-white/20 backdrop-blur-sm mb-4 p-2">
              <img src="/logo-harpro.png" alt="Logo" className="h-full w-full object-contain" />
            </div>
            <h1 className="text-white text-xl font-bold leading-tight tracking-wide uppercase">Report ULTG SBS</h1>
            <p className="text-white/70 text-sm mt-1 uppercase tracking-wider">UPT Surabaya</p>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="px-8 py-6 space-y-4">
            <div>
              <p className="text-sm font-semibold text-gray-800 mb-4">Masuk ke Sistem</p>
            </div>

            {/* Error */}
            {(error || isLocked) && (
              <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl px-3 py-2.5 animate-fade-in">
                {isLocked
                  ? <Clock className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />
                  : <AlertCircle className="h-4 w-4 text-red-500 flex-shrink-0 mt-0.5" />}
                <p className="text-sm text-red-700">
                  {isLocked
                    ? `Terlalu banyak percobaan. Coba lagi dalam ${remaining} detik.`
                    : error}
                </p>
              </div>
            )}

            {/* Username */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Username
              </label>
              <input
                type="text"
                autoComplete="username"
                placeholder="admin"
                value={username}
                onChange={e => { setUsername(e.target.value); onClearError() }}
                disabled={isLocked || loading}
                className="w-full h-11 rounded-xl border border-gray-300 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent disabled:bg-gray-50 disabled:text-gray-400 transition-colors"
              />
            </div>

            {/* Password */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1.5">
                Password
              </label>
              <div className="relative">
                <input
                  type={showPass ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={e => { setPassword(e.target.value); onClearError() }}
                  disabled={isLocked || loading}
                  className="w-full h-11 rounded-xl border border-gray-300 px-3 pr-10 text-sm focus:outline-none focus:ring-2 focus:ring-pln-blue focus:border-transparent disabled:bg-gray-50 disabled:text-gray-400 transition-colors"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={() => setShowPass(s => !s)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {/* Remember me */}
            <label className="flex items-center gap-2.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={remember}
                onChange={e => setRemember(e.target.checked)}
                className="h-4 w-4 rounded border-gray-300 text-pln-blue focus:ring-pln-blue"
              />
              <span className="text-sm text-gray-600">
                Ingat saya{' '}
                <span className="text-gray-400">(30 hari)</span>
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
              <p className="text-xs text-center text-amber-600">
                {5 - attempts} percobaan tersisa sebelum kunci sementara
              </p>
            )}
          </form>
        </div>

        {/* Footer */}
        <p className="text-center text-white/40 text-xs mt-6">
          Sistem Internal PLN &mdash; Akses Terbatas
        </p>
      </div>
    </div>
  )
}
