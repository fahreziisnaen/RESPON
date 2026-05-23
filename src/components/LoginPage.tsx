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
      if (left <= 0) { setLockUntil(0); setRemaining(0); clearInterval(interval) }
      else setRemaining(left)
    }, 500)
    return () => clearInterval(interval)
  }, [lockUntil])

  const isLocked = lockUntil > Date.now()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (isLocked || loading || !username.trim() || !password) return
    const ok = await onLogin(username.trim(), password, remember)
    if (!ok) {
      const next = attempts + 1
      setAttempts(next)
      if (next >= 5) { setLockUntil(Date.now() + 30_000); setAttempts(0) }
    } else {
      setAttempts(0)
    }
  }

  return (
    <div className="min-h-screen flex">

      {/* ── Left panel ───────────────────────────────────────────── */}
      <div className="hidden lg:flex lg:w-2/5 xl:w-1/2 bg-navy-gradient flex-col justify-between p-10 relative overflow-hidden">
        {/* Subtle dot grid */}
        <div className="absolute inset-0 opacity-[0.04]"
          style={{ backgroundImage: 'radial-gradient(circle, white 1px, transparent 1px)', backgroundSize: '28px 28px' }} />
        {/* Yellow left accent bar */}
        <div className="absolute top-0 left-0 w-1 h-full bg-pln-yellow" />
        {/* Glow orb */}
        <div className="absolute -bottom-32 -right-32 h-80 w-80 rounded-full pointer-events-none"
          style={{ background: 'radial-gradient(circle, rgba(0,91,172,0.35) 0%, transparent 65%)' }} />
        <div className="absolute top-24 -right-16 h-48 w-48 rounded-full pointer-events-none opacity-30"
          style={{ background: 'radial-gradient(circle, rgba(247,198,0,0.2) 0%, transparent 70%)' }} />

        {/* Brand */}
        <div className="relative">
          {/* Logo mark */}
          <div className="flex items-center gap-3 mb-12">
            <div className="h-12 w-12 rounded-xl bg-white flex items-center justify-center flex-shrink-0 shadow-card overflow-hidden ring-2 ring-white/30 ring-offset-2 ring-offset-transparent">
              <img src="/RESPON.jpg" className="h-full w-full object-cover" alt="logo" />
            </div>
            <div>
              <p className="text-white font-extrabold text-base leading-none tracking-wide">RESPON</p>
              <p className="text-pln-yellow font-bold text-xs leading-none mt-0.5 tracking-widest">REKAP EVALUASI SISTEM & PELAPORAN OPERASIONAL</p>
            </div>
          </div>

          <h1 className="text-white text-4xl font-extrabold leading-tight tracking-tight">
            REKAP EVALUASI<br />
            <span className="text-pln-yellow">SISTEM &amp;</span><br />
            <span className="text-white/80 text-3xl">PELAPORAN OPERASIONAL</span>
          </h1>
          <p className="text-white/40 text-sm mt-5 leading-relaxed max-w-xs">
            Terintegrasi untuk Operasi yang Andal — Platform rekap evaluasi dan pelaporan operasional terpadu.
          </p>
        </div>

        {/* Feature list */}
        <div className="relative space-y-3">
          {[
            'Deklarasi Gangguan ULTG via WhatsApp',
            'Laporan Gangguan ULTG Terstruktur',
            'Jurnal Manuver GI — Pembebasan & Penormalan',
            'Jurnal Gangguan & Beban Gardu Induk',
            'Laporan Progress Pekerjaan ULTG & GI',
            'Riwayat & Arsip Semua Laporan',
          ].map(f => (
            <div key={f} className="flex items-center gap-3 text-white/60 text-sm">
              <div className="h-1.5 w-1.5 rounded-full bg-pln-yellow flex-shrink-0" />
              {f}
            </div>
          ))}
          <p className="text-white/20 text-[11px] pt-4 uppercase tracking-widest">
            Akses Terbatas — Personil PLN Authorized
          </p>
        </div>
      </div>

      {/* ── Right panel: login form ───────────────────────────── */}
      <div className="flex-1 flex flex-col items-center justify-center px-5 py-10 bg-pln-surface">
        <div className="w-full max-w-sm animate-slide-up">

          {/* Mobile brand */}
          <div className="lg:hidden text-center mb-8">
            <div className="inline-flex items-center justify-center h-16 w-16 rounded-2xl bg-white mb-4 shadow-card-md overflow-hidden ring-2 ring-pln-blue/25 ring-offset-2 ring-offset-pln-surface">
              <img src="/RESPON.jpg" className="h-full w-full object-cover" alt="logo" />
            </div>
            <p className="text-pln-navy font-extrabold text-xl leading-none tracking-wide">RESPON</p>
            <p className="text-pln-blue font-bold text-sm leading-none mt-0.5 tracking-widest uppercase">Terintegrasi untuk Operasi yang Andal</p>
          </div>

          {/* Form card */}
          <div className="bg-white rounded-2xl border border-pln-border shadow-card-md overflow-hidden">
            {/* Top accent — yellow then blue, matching brand */}
            <div className="h-1 bg-gradient-to-r from-pln-yellow via-pln-blue to-pln-blue-light" />

            <form onSubmit={handleSubmit} className="px-6 py-7 space-y-5">
              <div>
                <h2 className="text-gray-900 font-bold text-lg">Masuk ke Sistem</h2>
                <p className="text-gray-400 text-xs mt-0.5">Gunakan akun yang telah diberikan admin</p>
              </div>

              {/* Error / Locked */}
              {(error || isLocked) && (
                <div className="flex items-start gap-2.5 bg-red-50 border border-red-200 rounded-xl px-3.5 py-3 animate-scale-in">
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
                <input type="text" autoComplete="username" placeholder="Masukkan username"
                  value={username}
                  onChange={e => { setUsername(e.target.value); onClearError() }}
                  disabled={isLocked || loading}
                  className="field-input" />
              </div>

              {/* Password */}
              <div>
                <label className="field-label">Password</label>
                <div className="relative">
                  <input type={showPass ? 'text' : 'password'} autoComplete="current-password"
                    placeholder="••••••••"
                    value={password}
                    onChange={e => { setPassword(e.target.value); onClearError() }}
                    disabled={isLocked || loading}
                    className="field-input pr-11" />
                  <button type="button" tabIndex={-1} onClick={() => setShowPass(s => !s)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 transition-colors">
                    {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              {/* Remember */}
              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                <div className="relative flex-shrink-0">
                  <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} className="sr-only peer" />
                  <div className="h-4 w-4 rounded border-2 border-pln-border peer-checked:bg-pln-blue peer-checked:border-pln-blue transition-colors flex items-center justify-center">
                    {remember && (
                      <svg className="h-2.5 w-2.5 text-white" viewBox="0 0 12 10" fill="none">
                        <path d="M1 5l3.5 4L11 1" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    )}
                  </div>
                </div>
                <span className="text-sm text-gray-600">Ingat saya <span className="text-gray-400">(30 hari)</span></span>
              </label>

              {/* Submit */}
              <Button type="submit" variant="primary" size="lg" fullWidth
                loading={loading}
                disabled={isLocked || !username.trim() || !password}
                icon={!loading ? <LogIn className="h-4 w-4" /> : undefined}>
                {loading ? 'Memverifikasi...' : 'Masuk'}
              </Button>

              {/* Attempt warning */}
              {attempts > 0 && attempts < 5 && !isLocked && (
                <div className="flex items-center justify-center gap-1.5 text-xs text-amber-600 animate-fade-in">
                  <Clock className="h-3 w-3" />
                  {5 - attempts} percobaan tersisa
                </div>
              )}
            </form>
          </div>

          <p className="text-center text-gray-400 text-xs mt-6 uppercase tracking-widest">
            RESPON &mdash; Akses Terbatas
          </p>
        </div>
      </div>
    </div>
  )
}
